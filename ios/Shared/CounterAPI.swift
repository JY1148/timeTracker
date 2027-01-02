import Foundation

struct CounterCategory: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let color: String
}

struct WidgetSnapshot: Decodable {
    let categories: [CounterCategory]
    let totals: [String: Int]
}

enum CounterAPI {
    static let base = URL(string: "https://timetracker.yanjinzhou0624.workers.dev")!

    static func request(path: String, token: String, body: [String: Any]? = nil) async throws -> Data {
        guard token.count >= 32 else { throw APIError.message("请先设置访问密钥") }
        var request = URLRequest(url: base.appending(path: path))
        request.timeoutInterval = 20
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let body {
            request.httpMethod = "POST"
            request.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let response = response as? HTTPURLResponse else { throw APIError.message("网络响应无效") }
        guard (200..<300).contains(response.statusCode) else {
            let message = (try? JSONSerialization.jsonObject(with: data) as? [String: String])?["error"]
            throw APIError.message(message ?? "请求失败 (\(response.statusCode))")
        }
        return data
    }

    static func today(token: String) async throws -> WidgetSnapshot {
        let start = Calendar.current.startOfDay(for: Date())
        let end = Calendar.current.date(byAdding: .day, value: 1, to: start)!
        let path = "/api/shortcut/widget?from=\(Int(start.timeIntervalSince1970 * 1000))&to=\(Int(end.timeIntervalSince1970 * 1000))"
        return try JSONDecoder().decode(WidgetSnapshot.self, from: await request(path: path, token: token))
    }

    static func increment(id: String, amount: Int, token: String) async throws {
        _ = try await request(path: "/api/shortcut/count", token: token,
                              body: ["categoryId": id, "id": UUID().uuidString, "amount": amount])
    }
}

enum APIError: LocalizedError {
    case message(String)
    var errorDescription: String? { if case .message(let text) = self { return text }; return nil }
}
