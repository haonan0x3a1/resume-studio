import CoreGraphics
import WebKit

// This disposable view renders the measured paper only. It cannot invoke the
// desktop bridge. No local or network URLs are needed, including for photos.
@MainActor final class PaperPDF: NSObject, WKNavigationDelegate {
  private var pending: CheckedContinuation<Void, Error>?
  private var watchdog: Task<Void, Never>?
  private func finish(_ error: Error? = nil) {
    watchdog?.cancel()
    guard let request = pending else { return }
    pending = nil
    if let error { request.resume(throwing: error) } else { request.resume() }
  }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { finish() }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    finish(error)
  }
  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) { finish(error) }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    finish(Problem("PDF 渲染中断，请重试。"))
  }
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    decisionHandler(
      action.request.url?.absoluteString == "about:blank" && action.navigationType == .other
        ? .allow : .cancel)
  }

  func make(_ spec: Fields) async throws -> Data {
    guard let height = spec["height"] as? CGFloat, height.isFinite, (40...4800).contains(height),
      let count = spec["pages"] as? Int, (1...300).contains(count),
      let content = spec["content"] as? String, content.utf8.count <= 100 * MB,
      let path = Bundle.main.url(forResource: "ui", withExtension: "css", subdirectory: "Web")
    else { throw Problem("页面过长，请选择 A4 自动分页或拆分简历。") }
    let css = try String(contentsOf: path, encoding: .utf8)
    let html = """
      <!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
      <style>\(css)
      html,body {margin:0; padding:0; overflow:visible; background:white; color-scheme:only light}
      body > div > .sheet {position:absolute;left:0;overflow:hidden}
      </style></head><body>\(content)</body></html>
      """
    let width = CGFloat(210) * 96 / 25.4
    let pageHeight = height * 96 / 25.4
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.defaultWebpagePreferences.allowsContentJavaScript = false
    let view = WKWebView(
      frame: NSRect(x: 0, y: 0, width: ceil(width), height: ceil(pageHeight)), configuration: config
    )
    view.navigationDelegate = self
    defer {
      view.navigationDelegate = nil
      view.stopLoading()
    }
    try await withCheckedThrowingContinuation { continuation in
      pending = continuation
      watchdog = Task { [weak self] in
        do { try await Task.sleep(nanoseconds: 25_000_000_000) } catch { return }
        self?.finish(Problem("PDF 页面加载超时，请重试。"))
      }
      view.loadHTMLString(html, baseURL: nil)
    }
    let measurement = try await view.callAsyncJavaScript(
      """
      await document.fonts.ready
      await Promise.all([...document.images].map(i=>i.decode()))
      return [...document.querySelectorAll('body > div > .sheet')].map((sheet,i) => {
        sheet.style.top = (stride*i)+'px'
        const box = sheet.getBoundingClientRect()
        const links = [...sheet.querySelectorAll('a[href]')].flatMap(a=>
          [...a.getClientRects()].map(r=>({x:r.left-box.left,y:r.top-box.top,w:r.width,h:r.height,url:a.getAttribute('href')})))
        return {width:box.width,height:box.height,overflow:sheet.scrollHeight-sheet.clientHeight,links}
      })
      """, arguments: ["stride": ceil(pageHeight)], in: nil, contentWorld: .defaultClient)
    let badPage = Problem("PDF 与预览尺寸不一致，未覆盖文件。请检查页面内容与边距。")
    guard let pages = measurement as? [Fields], pages.count == count else { throw badPage }
    let buffer = NSMutableData()
    var rect = CGRect(x: 0, y: 0, width: width * 0.75, height: pageHeight * 0.75)
    let info =
      [kCGPDFContextCreator: "Resume Studio", kCGPDFContextTitle: spec["title"] as? String ?? "简历"]
      as CFDictionary
    guard let consumer = CGDataConsumer(data: buffer),
      let context = CGContext(consumer: consumer, mediaBox: &rect, info)
    else { throw badPage }
    for (index, page) in pages.enumerated() {
      guard let w = page["width"] as? CGFloat, let h = page["height"] as? CGFloat,
        abs(w - width) < 1, abs(h - pageHeight) < 1, (page["overflow"] as? Int ?? 10) <= 1
      else { throw badPage }
      let request = WKPDFConfiguration()
      request.rect = CGRect(
        x: 0, y: CGFloat(index) * ceil(pageHeight), width: width, height: pageHeight)
      let data = try await view.pdf(configuration: request)
      try autoreleasepool {
        guard let provider = CGDataProvider(data: data as CFData),
          let pdf = CGPDFDocument(provider),
          pdf.numberOfPages == 1, let sheet = pdf.page(at: 1)
        else { throw badPage }
        let box = sheet.getBoxRect(.mediaBox)
        guard abs(box.width - width) < 2, abs(box.height - pageHeight) < 2 else { throw badPage }
        context.beginPDFPage(nil)
        context.saveGState()
        context.scaleBy(x: rect.width / box.width, y: rect.height / box.height)
        context.translateBy(x: -box.minX, y: -box.minY)
        context.drawPDFPage(sheet)
        context.restoreGState()
        // Core Graphics keeps the text and paths, but annotations need to
        // be re-attached in PDF coordinates after converting CSS px to pt.
        for link in page["links"] as? [Fields] ?? [] {
          guard let raw = link["url"] as? String, let url = URL(string: raw),
            ["https", "http", "mailto", "tel"].contains(url.scheme?.lowercased() ?? ""),
            let x = link["x"] as? CGFloat, let y = link["y"] as? CGFloat,
            let w = link["w"] as? CGFloat, let h = link["h"] as? CGFloat
          else { continue }
          let r = CGRect(
            x: x * 0.75, y: rect.height - (y + h) * 0.75, width: w * 0.75, height: h * 0.75
          ).intersection(rect)
          if !r.isEmpty { context.setURL(url as CFURL, for: r) }
        }
        context.endPDFPage()
      }
    }
    context.closePDF()
    guard let final = CGDataProvider(data: buffer), CGPDFDocument(final)?.numberOfPages == count
    else { throw badPage }
    return buffer as Data
  }
}
