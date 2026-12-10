import Foundation
import UserNotifications
import os.log
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Owns the companion timer natively: persists it, ports the web reducer
/// (src/lib/companion.ts) for Live Activity intent actions, and derives the
/// Live Activity + end-of-phase notification from each new state.
final class CompanionEngine {
    static let shared = CompanionEngine()
    static let endNotificationId = "companion-end"
    static let didChangeNotification = Notification.Name("CompanionEngineDidChange")
    private let log = OSLog(subsystem: "com.kunkun1234.lifeos", category: "CompanionEngine")

    private(set) var timer: CompanionTimerState
    private(set) var config = CompanionEngineConfig()

    private let timerKey = "companion.timer.v1"
    private let configKey = "companion.config.v1"
    private let defaults = UserDefaults.standard
    private var lastEffectsKey: String?

    private init() {
        let now = Self.now()
        if let data = defaults.data(forKey: timerKey),
           let t = try? JSONDecoder().decode(CompanionTimerState.self, from: data) {
            timer = t
        } else {
            timer = CompanionTimerState.default(now: now)
        }
        if let data = defaults.data(forKey: configKey),
           let c = try? JSONDecoder().decode(CompanionEngineConfig.self, from: data) {
            config = c
        }
        // Catch up with real time in case a phase ended while the app was dead.
        apply(tickTimer(timer, now: Self.now()), notifyWeb: false)
    }

    static func now() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

    static func dayKey(now: Int64) -> String {
        let d = Date(timeIntervalSince1970: TimeInterval(now) / 1000)
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }

    // MARK: - Reducer port (keep in sync with src/lib/companion.ts)

    private func rollDay(_ t: CompanionTimerState, now: Int64) -> CompanionTimerState {
        let today = Self.dayKey(now: now)
        if t.roundDay == today { return t }
        var t2 = t; t2.round = 0; t2.roundDay = today
        return t2
    }

    func startTimer(_ t: CompanionTimerState, now: Int64) -> CompanionTimerState {
        var t2 = rollDay(t, now: now)
        let dur = config.durationMs(phase: t2.phase)
        t2.status = "running"; t2.endsAt = now + dur; t2.remainingMs = dur; t2.updatedAt = now
        return t2
    }

    func pauseTimer(_ t: CompanionTimerState, now: Int64) -> CompanionTimerState {
        guard t.status == "running" else { return t }
        var t2 = t
        let remaining = max(0, (t.endsAt ?? now) - now)
        t2.status = remaining <= 0 ? "finished" : "paused"
        t2.remainingMs = remaining
        t2.endsAt = remaining <= 0 ? t.endsAt : nil
        t2.updatedAt = now
        return t2
    }

    func resumeTimer(_ t: CompanionTimerState, now: Int64) -> CompanionTimerState {
        guard t.status == "paused" else { return t }
        var t2 = t
        t2.status = "running"; t2.endsAt = now + t.remainingMs; t2.updatedAt = now
        return t2
    }

    func resetTimer(_ t: CompanionTimerState, now: Int64) -> CompanionTimerState {
        var t2 = rollDay(t, now: now)
        t2.status = "idle"; t2.endsAt = nil; t2.remainingMs = 0; t2.updatedAt = now
        return t2
    }

    func switchPhase(_ t: CompanionTimerState, now: Int64) -> CompanionTimerState {
        var t2 = rollDay(t, now: now)
        t2.phase = t2.phase == "work" ? "rest" : "work"
        t2.status = "idle"; t2.endsAt = nil; t2.remainingMs = 0; t2.updatedAt = now
        return t2
    }

    func tickTimer(_ t: CompanionTimerState, now: Int64) -> CompanionTimerState {
        var t2 = rollDay(t, now: now)
        if t2.status == "running", let ends = t2.endsAt {
            if ends <= now {
                t2.status = "finished"; t2.remainingMs = 0
                if t2.phase == "work" { t2.round += 1 }
                t2.updatedAt = now
                return t2
            }
            let remaining = ends - now
            if abs(remaining - t2.remainingMs) >= 500 { t2.remainingMs = remaining }
        }
        return t2
    }

    // MARK: - Intent actions (same semantics as the web store actions)

    func toggle() {
        let now = Self.now()
        let t = tickTimer(timer, now: now)
        switch t.status {
        case "idle", "finished": apply(startTimer(t, now: now), notifyWeb: true)
        case "running":          apply(pauseTimer(t, now: now), notifyWeb: true)
        case "paused":           apply(resumeTimer(t, now: now), notifyWeb: true)
        default:                 apply(t, notifyWeb: true)
        }
    }

    func reset() { apply(resetTimer(timer, now: Self.now()), notifyWeb: true) }

    func switchPhase() { apply(switchPhase(timer, now: Self.now()), notifyWeb: true) }

    // MARK: - JS sync (one idempotent entry point)

    /// Applies the payload from the web `Companion.sync` bridge call.
    /// Native wins for the timer only when the stored timer is newer.
    func sync(payload: [String: Any]) {
        func int(_ v: Any?) -> Int? {
            if let n = v as? NSNumber { return n.intValue }
            return v as? Int
        }
        func bool(_ v: Any?, def: Bool) -> Bool {
            if let n = v as? NSNumber { return n.boolValue }
            if let b = v as? Bool { return b }
            return def
        }
        if let w = int(payload["workMinutes"]) { config.workMinutes = w }
        if let r = int(payload["restMinutes"]) { config.restMinutes = r }
        config.liveActivity = bool(payload["liveActivity"], def: config.liveActivity)
        config.notify = bool(payload["notify"], def: config.notify)
        if let a = payload["accentHex"] as? String { config.accentHex = a }
        persistConfig()

        // Rebuild the incoming timer from the flat payload.
        let incoming = CompanionTimerState(
            phase: (payload["phase"] as? String) ?? timer.phase,
            status: (payload["status"] as? String) ?? "idle",
            endsAt: (payload["endsAt"] as? NSNumber)?.int64Value,
            remainingMs: (payload["remainingMs"] as? NSNumber)?.int64Value ?? 0,
            round: int(payload["round"]) ?? timer.round,
            roundDay: timer.roundDay,
            updatedAt: Self.now())
        // The web store is authoritative here (it sent the current truth);
        // adopt unless our own copy is somehow newer.
        if incoming.updatedAt >= timer.updatedAt || timer.updatedAt == 0 {
            apply(incoming, notifyWeb: false)
        } else {
            apply(tickTimer(timer, now: Self.now()), notifyWeb: false)
        }
        os_log("sync: %{public}@/%{public}@ round=%d la=%{BOOL}d notify=%{BOOL}d",
               log: log, type: .default, timer.phase, timer.status, timer.round,
               config.liveActivity, config.notify)
    }

    func currentTimerDictionary() -> [String: Any] {
        tickTimer(timer, now: Self.now()).dictionary()
    }

    // MARK: - Effects

    private func persist() {
        if let data = try? JSONEncoder().encode(timer) {
            defaults.set(data, forKey: timerKey)
        }
    }

    private func persistConfig() {
        if let data = try? JSONEncoder().encode(config) {
            defaults.set(data, forKey: configKey)
        }
    }

    private func apply(_ t: CompanionTimerState, notifyWeb: Bool) {
        timer = t
        persist()
        let pausedSecs = t.status == "paused" ? t.remainingMs / 1000 : 0
        let key = "\(t.phase)|\(t.status)|\(t.endsAt ?? 0)|\(pausedSecs)|\(t.round)|\(config.accentHex)|\(config.liveActivity)|\(config.notify)"
        if key != lastEffectsKey {
            lastEffectsKey = key
            updateActivity(t)
            updateNotification(t)
        }
        if notifyWeb {
            NotificationCenter.default.post(
                name: Self.didChangeNotification,
                object: nil,
                userInfo: ["timer": t.dictionary()])
        }
    }

    /// Posts the `companionAction` event with `open: true` so the web opens
    /// the sheet (used by the lifeos://companion deep link).
    func notifyOpenRequested() {
        NotificationCenter.default.post(
            name: Self.didChangeNotification,
            object: nil,
            userInfo: ["timer": currentTimerDictionary(), "open": true])
    }

    private func updateActivity(_ t: CompanionTimerState) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let show = config.liveActivity &&
                (t.status == "running" || t.status == "paused" || t.status == "finished")
            let activities = Activity<CompanionAttributes>.activities
            if !show {
                for a in activities {
                    Task { await a.end(nil, dismissalPolicy: .immediate) }
                }
                return
            }
            let total = config.durationMs(phase: t.phase) / 1000
            let state = CompanionAttributes.ContentState(
                phase: t.phase,
                status: t.status,
                endsAt: t.endsAt.map { Date(timeIntervalSince1970: TimeInterval($0) / 1000) },
                remainingSeconds: Int(t.remainingMs / 1000),
                totalSeconds: Int(total),
                round: t.round,
                accentHex: config.accentHex)
            if let activity = activities.first {
                let stale = (t.status == "running" && t.endsAt != nil)
                    ? Date(timeIntervalSince1970: TimeInterval(t.endsAt!) / 1000)
                    : nil
                Task {
                    await activity.update(ActivityContent(state: state, staleDate: stale))
                }
            } else {
                do {
                    let stale = (t.status == "running" && t.endsAt != nil)
                        ? Date(timeIntervalSince1970: TimeInterval(t.endsAt!) / 1000)
                        : nil
                    _ = try Activity<CompanionAttributes>.request(
                        attributes: CompanionAttributes(),
                        content: ActivityContent(state: state, staleDate: stale),
                        pushType: nil)
                    os_log("live activity requested", log: log, type: .default)
                } catch {
                    os_log("live activity request failed: %{public}@",
                           log: log, type: .error, error.localizedDescription)
                }
            }
        }
        #endif
    }

    private func updateNotification(_ t: CompanionTimerState) {
        let center = UNUserNotificationCenter.current()
        if config.notify, t.status == "running", let ends = t.endsAt, ends > Self.now() {
            let content = UNMutableNotificationContent()
            if t.phase == "work" {
                content.title = "专注结束"
                content.body = "第 \(t.round + 1) 轮专注完成，休息一下吧"
            } else {
                content.title = "休息结束"
                content.body = "休息好了，回来继续专注吧"
            }
            content.sound = .default
            let trigger = UNTimeIntervalNotificationTrigger(
                timeInterval: TimeInterval(ends - Self.now()) / 1000,
                repeats: false)
            let req = UNNotificationRequest(
                identifier: Self.endNotificationId,
                content: content,
                trigger: trigger)
            center.add(req) { err in
                if let err = err {
                    os_log("notification schedule failed: %{public}@",
                           log: self.log, type: .error, err.localizedDescription)
                }
            }
        } else {
            center.removePendingNotificationRequests(withIdentifiers: [Self.endNotificationId])
            center.removeDeliveredNotifications(withIdentifiers: [Self.endNotificationId])
        }
    }

    // MARK: - DEBUG hooks

    #if DEBUG
    /// `-companionDemo running|paused|finished` feeds a demo state.
    func applyDemo(_ mode: String) {
        let now = Self.now()
        var t = CompanionTimerState.default(now: now)
        let dur: Int64 = 25 * 60_000
        switch mode {
        case "running":
            t.status = "running"; t.endsAt = now + dur; t.remainingMs = dur; t.round = 1
        case "paused":
            t.status = "paused"; t.remainingMs = 8 * 60_000; t.round = 1
        case "finished":
            t.status = "finished"; t.round = 2
        case "ending15":
            t.status = "running"; t.endsAt = now + 15_000; t.remainingMs = 15_000
        default:
            return
        }
        t.updatedAt = now
        apply(t, notifyWeb: true)
    }
    #endif
}
