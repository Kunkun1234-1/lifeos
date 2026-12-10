import SwiftUI
import WidgetKit

@main
struct CompanionWidgetBundle: WidgetBundle {
    var body: some Widget {
        if #available(iOS 17.0, *) {
            return WidgetBundleBuilder.buildBlock(CompanionLiveActivity())
        }
        return WidgetBundleBuilder.buildBlock(EmptyWidget())
    }
}

struct EmptyWidget: Widget {
    var body: some WidgetConfiguration {
        EmptyWidgetConfiguration()
    }
}
