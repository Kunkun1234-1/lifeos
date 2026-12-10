import Foundation
import ActivityKit

/// Live Activity attributes shared between the app and the CompanionWidget
/// extension. ContentState must stay small (system serializes it, ~4KB cap).
@available(iOS 16.1, *)
struct CompanionAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var phase: String            // "work" | "rest"
        var status: String           // "idle" | "running" | "paused" | "finished"
        var endsAt: Date?            // countdown target while running
        var remainingSeconds: Int    // used while paused / finished
        var totalSeconds: Int        // duration of current phase
        var round: Int
        var accentHex: String
    }
}

/// Mirror of the web CompanionTimer (src/lib/companion.ts). `endsAt` and
/// `updatedAt` are milliseconds since the Unix epoch, like on the JS side.
struct CompanionTimerState: Codable {
    var phase: String
    var status: String
    var endsAt: Int64?
    var remainingMs: Int64
    var round: Int
    var roundDay: String
    var updatedAt: Int64

    static func `default`(now: Int64) -> CompanionTimerState {
        CompanionTimerState(phase: "work", status: "idle", endsAt: nil,
                            remainingMs: 0, round: 0,
                            roundDay: CompanionEngine.dayKey(now: now),
                            updatedAt: now)
    }

    /// Tolerant decode of the JS dictionary shape ({phase,status,endsAt,
    /// remainingMs,round,roundDay,updatedAt}) where numbers may arrive as
    /// NSNumber/Double/Int.
    static func from(dict: [String: Any]) -> CompanionTimerState? {
        func str(_ v: Any?) -> String? { v as? String }
        func int(_ v: Any?) -> Int64? {
            if let n = v as? NSNumber { return n.int64Value }
            if let i = v as? Int { return Int64(i) }
            return nil
        }
        guard let phase = str(dict["phase"]), let status = str(dict["status"]) else {
            return nil
        }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        return CompanionTimerState(
            phase: phase,
            status: status,
            endsAt: int(dict["endsAt"]),
            remainingMs: int(dict["remainingMs"]) ?? 0,
            round: Int(int(dict["round"]) ?? 0),
            roundDay: str(dict["roundDay"]) ?? CompanionEngine.dayKey(now: now),
            updatedAt: int(dict["updatedAt"]) ?? now)
    }

    func dictionary() -> [String: Any] {
        [
            "phase": phase,
            "status": status,
            "endsAt": endsAt as Any,
            "remainingMs": remainingMs,
            "round": round,
            "roundDay": roundDay,
            "updatedAt": updatedAt,
        ]
    }
}

/// Config bits that arrive in the JS `sync` payload.
struct CompanionEngineConfig: Codable {
    var workMinutes: Int = 25
    var restMinutes: Int = 5
    var liveActivity: Bool = true
    var notify: Bool = true
    var accentHex: String = "#7c6cf0"

    func durationMs(phase: String) -> Int64 {
        Int64((phase == "work" ? workMinutes : restMinutes) * 60_000)
    }
}
