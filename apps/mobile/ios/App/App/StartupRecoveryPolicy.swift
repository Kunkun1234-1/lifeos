import Foundation

/// A loaded bundled fallback is not a successful remote connection.
/// Keep this independent of UIKit so the state transitions can be regression tested.
enum StartupRecoveryPolicy {
    enum Decision: Equatable { case waiting, connected, reconnect }

    private static func effectivePort(_ url: URL) -> Int? {
        url.port ?? (url.scheme == "https" ? 443 : url.scheme == "http" ? 80 : nil)
    }

    private static func sameOrigin(_ lhs: URL, _ rhs: URL) -> Bool {
        lhs.scheme == rhs.scheme && lhs.host == rhs.host && effectivePort(lhs) == effectivePort(rhs)
    }

    static func decision(server: URL, local: URL, current: URL?, loading: Bool,
                         deadlineExpired: Bool) -> Decision {
        guard !sameOrigin(server, local) else { return .waiting }
        if !loading, let current = current {
            if sameOrigin(current, server) { return .connected }
            if sameOrigin(current, local) { return .reconnect }
        }
        return deadlineExpired ? .reconnect : .waiting
    }
}
