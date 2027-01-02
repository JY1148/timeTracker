import SwiftUI
import Security

enum PrivateToken {
    private static let service = "com.jy1148.dailycounter"
    static func read() -> String {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service,
                                    kSecReturnData as String: true,
                                    kSecMatchLimit as String: kSecMatchLimitOne]
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return "" }
        return String(decoding: data, as: UTF8.self)
    }
    static func save(_ token: String) {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                    kSecAttrService as String: service]
        SecItemDelete(query as CFDictionary)
        if !token.isEmpty {
            var item = query
            item[kSecValueData as String] = Data(token.utf8)
            item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(item as CFDictionary, nil)
        }
    }
}

@main struct DailyCounterApp: App {
    var body: some Scene { WindowGroup { CounterHome() } }
}

struct CounterHome: View {
    @State private var token = PrivateToken.read()
    @State private var draft = ""
    @State private var categories: [CounterCategory] = []
    @State private var totals: [String: Int] = [:]
    @State private var error = ""
    @State private var saving = false
    @State private var showSettings = false

    var body: some View {
        NavigationStack {
            Group {
                if token.isEmpty {
                    ContentUnavailableView("连接计数器", systemImage: "plus.circle",
                                           description: Text("输入 Cloudflare 中设置的 COUNTER_TOKEN"))
                } else {
                    ScrollView {
                        LazyVStack(spacing: 12) {
                            ForEach(categories) { category in
                                VStack(alignment: .leading, spacing: 12) {
                                    HStack {
                                        Text(category.name).font(.headline)
                                        Spacer()
                                        Text("今天 \(totals[category.id, default: 0])")
                                            .font(.title3.bold())
                                    }
                                    HStack {
                                        ForEach([1, 5, 10], id: \.self) { amount in
                                            Button("+\(amount)") { Task { await add(category.id, amount) } }
                                                .buttonStyle(.borderedProminent)
                                                .frame(maxWidth: .infinity)
                                        }
                                    }
                                }
                                .padding().background(.thinMaterial, in: RoundedRectangle(cornerRadius: 18))
                            }
                        }.padding()
                    }
                }
            }
            .navigationTitle("Daily Counter")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("设置") { draft = token; showSettings = true }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("刷新", systemImage: "arrow.clockwise") { Task { await refresh() } }
                }
            }
            .overlay(alignment: .bottom) {
                if !error.isEmpty {
                    Text(error).padding().background(.red.opacity(0.15), in: RoundedRectangle(cornerRadius: 12))
                }
            }
            .sheet(isPresented: $showSettings) {
                NavigationStack {
                    Form {
                        SecureField("COUNTER_TOKEN", text: $draft)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                        Text("密钥只保存在本机 Keychain。小组件需要在添加时单独输入相同密钥。不要填 NOTION_TOKEN。")
                            .font(.footnote)
                    }
                    .navigationTitle("连接 Worker")
                    .toolbar {
                        Button("保存") {
                            token = draft.trimmingCharacters(in: .whitespacesAndNewlines)
                            PrivateToken.save(token)
                            showSettings = false
                            Task { await refresh() }
                        }
                    }
                }
            }
            .task { if !token.isEmpty { await refresh() } else { showSettings = true } }
        }
    }

    private func refresh() async {
        do {
            let state = try await CounterAPI.today(token: token)
            categories = state.categories
            totals = state.totals
            error = ""
        } catch { self.error = error.localizedDescription }
    }
    private func add(_ id: String, _ amount: Int) async {
        guard !saving else { return }
        saving = true
        defer { saving = false }
        do {
            try await CounterAPI.increment(id: id, amount: amount, token: token)
            totals[id, default: 0] += amount
            error = ""
        } catch { self.error = error.localizedDescription }
    }
}
