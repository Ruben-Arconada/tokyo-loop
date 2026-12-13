import WebKit

/// An exact map of packaged resources. No request path goes to the filesystem.
@MainActor
final class LocalGame: NSObject, WKURLSchemeHandler {
    static let origin = URL(string: "japanloop://localhost/")!
    static let entry = origin.appendingPathComponent("index.html")
    static let privacy = origin.appendingPathComponent("privacy/", isDirectory: true)
    private var files = [URL: (file: URL, mime: String)]()

    override init() {
        super.init()
        let types = ["html": "text/html", "css": "text/css", "js": "text/javascript",
                     "png": "image/png", "webmanifest": "application/manifest+json"]
        let root = Bundle.main.bundleURL.appendingPathComponent("Web", isDirectory: true)
        for directory in ["", "assets", "icons", "privacy"] {
            let folder = root.appendingPathComponent(directory, isDirectory: true)
            let resources = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
            for file in resources ?? [] {
                guard let mime = types[file.pathExtension] else { continue }
                let url = Self.origin.appendingPathComponent(directory).appendingPathComponent(file.lastPathComponent)
                files[url] = (file, mime)
            }
        }
        files[Self.privacy] = files[Self.privacy.appendingPathComponent("index.html")]
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard task.request.httpMethod == "GET", let url = task.request.url, let resource = files[url],
              let data = try? Data(contentsOf: resource.file, options: .mappedIfSafe) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        // The inline startup check and styles are part of the store build.
        let policy = "default-src 'none'; script-src japanloop: 'unsafe-inline'; style-src japanloop: 'unsafe-inline'; img-src japanloop: data: blob:; media-src japanloop: blob:; manifest-src japanloop:; connect-src japanloop:; base-uri 'none'; form-action 'none'"
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: [
            "Content-Type": resource.mime, "Content-Security-Policy": policy, "Cache-Control": "no-store"
        ])!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {} // Reads finish synchronously.
}
