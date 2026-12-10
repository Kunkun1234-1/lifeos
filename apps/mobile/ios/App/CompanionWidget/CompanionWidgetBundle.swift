import SwiftUI
import WidgetKit

struct LifeOSWidgetEntry: TimelineEntry {
    let date: Date
}

struct LifeOSWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> LifeOSWidgetEntry {
        LifeOSWidgetEntry(date: Date())
    }

    func getSnapshot(in context: Context, completion: @escaping (LifeOSWidgetEntry) -> Void) {
        completion(LifeOSWidgetEntry(date: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LifeOSWidgetEntry>) -> Void) {
        let now = Date()
        let next = Calendar.current.date(byAdding: .minute, value: 30, to: now) ?? now.addingTimeInterval(1800)
        completion(Timeline(entries: [LifeOSWidgetEntry(date: now)], policy: .after(next)))
    }
}

struct CompanionHomeWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: LifeOSWidgetEntry

    private var dateLabel: String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "zh_CN")
        f.dateFormat = "M月d日 EEEE"
        return f.string(from: entry.date)
    }

    var body: some View {
        switch family {
        case .systemMedium:
            HStack(spacing: 14) {
                CompanionHeadView(size: 58)
                VStack(alignment: .leading, spacing: 5) {
                    HStack(spacing: 6) {
                        Text("LifeOS")
                            .font(.system(size: 16, weight: .bold, design: .rounded))
                            .foregroundStyle(Color(hex: "13201A"))
                        Text("专注陪伴")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(Color(hex: "096149"))
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(Color(hex: "096149").opacity(0.12), in: Capsule())
                    }
                    Text(dateLabel)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(Color(hex: "5F6D66"))
                    Text("点击快速进入番茄专注与今日计划")
                        .font(.system(size: 12))
                        .foregroundStyle(Color(hex: "2F3D36"))
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            .padding(14)
            .containerBackground(Color(hex: "F5F6EE"), for: .widget)
            .widgetURL(URL(string: "lifeos://companion"))

        case .accessoryRectangular:
            HStack(spacing: 8) {
                CompanionHeadView(size: 30)
                VStack(alignment: .leading, spacing: 2) {
                    Text("LifeOS")
                        .font(.system(size: 13, weight: .bold, design: .rounded))
                    Text("点击开启专注陪伴")
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
            .containerBackground(.clear, for: .widget)
            .widgetURL(URL(string: "lifeos://companion"))

        default:
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    CompanionHeadView(size: 40)
                    Spacer()
                    Image(systemName: "timer")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(Color(hex: "096149"))
                }
                Spacer(minLength: 0)
                Text("LifeOS")
                    .font(.system(size: 15, weight: .bold, design: .rounded))
                    .foregroundStyle(Color(hex: "13201A"))
                Text(dateLabel)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(Color(hex: "5F6D66"))
                    .lineLimit(1)
                Text("轻点开始专注")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(Color(hex: "096149"))
            }
            .padding(12)
            .containerBackground(Color(hex: "F5F6EE"), for: .widget)
            .widgetURL(URL(string: "lifeos://companion"))
        }
    }
}

struct CompanionHomeWidget: Widget {
    let kind = "LifeOSHomeWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: LifeOSWidgetProvider()) { entry in
            CompanionHomeWidgetView(entry: entry)
        }
        .configurationDisplayName("LifeOS 专注陪伴")
        .description("在主屏幕或锁屏查看专注小伙伴，点击快速开启专注与今日计划。")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

@main
struct CompanionWidgetBundle: WidgetBundle {
    var body: some Widget {
        CompanionHomeWidget()
        if #available(iOS 17.0, *) {
            CompanionLiveActivity()
        }
    }
}
