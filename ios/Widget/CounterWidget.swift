import AppIntents
import SwiftUI
import WidgetKit

struct ConfigureCounters: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "五个常用计数器"
    static var description = IntentDescription("填写 COUNTER_TOKEN，并按顺序输入最多五个类别 ID，以英文逗号分隔。")
    @Parameter(title: "COUNTER_TOKEN") var token: String
    @Parameter(title: "类别 ID，逗号分隔") var categoryIDs: String
    init() {
        token = ""
        categoryIDs = "work,learn,exercise,family,rest"
    }
}

struct AddCount: AppIntent {
    static var title: LocalizedStringResource = "记录一次"
    static var openAppWhenRun = false
    @Parameter(title: "类别 ID") var categoryID: String
    @Parameter(title: "访问密钥") var token: String
    init() {}
    init(categoryID: String, token: String) {
        self.categoryID = categoryID
        self.token = token
    }
    func perform() async throws -> some IntentResult {
        try await CounterAPI.increment(id: categoryID, amount: 1, token: token)
        WidgetCenter.shared.reloadTimelines(ofKind: "DailyCounterWidget")
        return .result()
    }
}

struct CountEntry: TimelineEntry {
    let date: Date
    let categories: [CounterCategory]
    let totals: [String: Int]
    let token: String
    let message: String?
}

struct CountProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> CountEntry {
        CountEntry(date: .now, categories: [], totals: [:], token: "", message: "正在读取…")
    }
    func snapshot(for configuration: ConfigureCounters, in context: Context) async -> CountEntry {
        await entry(for: configuration)
    }
    func timeline(for configuration: ConfigureCounters, in context: Context) async -> Timeline<CountEntry> {
        let current = await entry(for: configuration)
        return Timeline(entries: [current], policy: .after(Date().addingTimeInterval(15 * 60)))
    }
    private func entry(for config: ConfigureCounters) async -> CountEntry {
        let ids = config.categoryIDs.split(separator: ",").map {
            $0.trimmingCharacters(in: .whitespacesAndNewlines)
        }.filter { !$0.isEmpty }
        guard !config.token.isEmpty else {
            return CountEntry(date: .now, categories: [], totals: [:], token: "", message: "长按小组件，编辑并填写密钥")
        }
        do {
            let snapshot = try await CounterAPI.today(token: config.token)
            let ordered = ids.prefix(5).compactMap { id in snapshot.categories.first { $0.id == id } }
            return CountEntry(date: .now, categories: ordered, totals: snapshot.totals,
                              token: config.token, message: ordered.isEmpty ? "请检查类别 ID" : nil)
        } catch {
            return CountEntry(date: .now, categories: [], totals: [:], token: config.token,
                              message: error.localizedDescription)
        }
    }
}

struct CounterWidgetView: View {
    let entry: CountEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text("今天的记录").font(.headline)
            if let message = entry.message {
                Text(message).font(.caption).foregroundStyle(.secondary)
            }
            ForEach(entry.categories) { category in
                HStack {
                    Text(category.name).lineLimit(1)
                    Spacer()
                    Text("\(entry.totals[category.id, default: 0])").monospacedDigit()
                    Button(intent: AddCount(categoryID: category.id, token: entry.token)) {
                        Image(systemName: "plus.circle.fill").font(.title2)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(category.name) 加一")
                }.font(.subheadline)
            }
            Spacer(minLength: 0)
        }.containerBackground(.fill.tertiary, for: .widget)
            .padding(.horizontal, 5)
    }
}

@main struct DailyCounterWidget: Widget {
    let kind = "DailyCounterWidget"
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: ConfigureCounters.self, provider: CountProvider()) {
            CounterWidgetView(entry: $0)
        }
        .configurationDisplayName("Daily Counter")
        .description("在主屏幕直接记录五个常用项目。")
        .supportedFamilies([.systemLarge])
    }
}
