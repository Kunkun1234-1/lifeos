import AppIntents

/// Interactive Live Activity buttons. perform() runs in the app process, so
/// the intents just drive CompanionEngine (which persists, updates the
/// activity and posts companionAction back to the web layer).
@available(iOS 17.0, *)
struct ToggleCompanionIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "开始/暂停"
    static var description = IntentDescription("切换陪伴计时运行状态")
    func perform() async throws -> some IntentResult {
        CompanionEngine.shared.toggle()
        return .result()
    }
}

@available(iOS 17.0, *)
struct ResetCompanionIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "重置"
    static var description = IntentDescription("重置陪伴计时")
    func perform() async throws -> some IntentResult {
        CompanionEngine.shared.reset()
        return .result()
    }
}

@available(iOS 17.0, *)
struct SwitchCompanionPhaseIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "切换阶段"
    static var description = IntentDescription("在工作与休息之间切换")
    func perform() async throws -> some IntentResult {
        CompanionEngine.shared.switchPhase()
        return .result()
    }
}
