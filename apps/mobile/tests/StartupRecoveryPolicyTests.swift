import Foundation

@main
struct StartupRecoveryPolicyTests {
    static func main() {
        let remote = URL(string: "https://lifeos-topaz-chi.vercel.app")!
        let local = URL(string: "capacitor://localhost")!
        func check(_ name: String, _ current: String?, loading: Bool, expired: Bool,
                   expected: StartupRecoveryPolicy.Decision, server: URL = remote) {
            let result = StartupRecoveryPolicy.decision(server: server, local: local,
                current: current.flatMap(URL.init(string:)), loading: loading, deadlineExpired: expired)
            precondition(result == expected, "\(name): expected \(expected), got \(result)")
            print("PASS: \(name)")
        }
        check("normal login redirect", "https://lifeos-topaz-chi.vercel.app/login", loading: false, expired: false, expected: .connected)
        check("slow initial request", nil, loading: true, expired: false, expected: .waiting)
        check("hung initial request", nil, loading: true, expired: true, expected: .reconnect)
        check("offline fallback", "capacitor://localhost/offline.html", loading: false, expired: false, expected: .reconnect)
        check("old inert placeholder", "capacitor://localhost/index.html", loading: false, expired: false, expected: .reconnect)
        check("retry pending", "capacitor://localhost/offline.html", loading: true, expired: false, expected: .waiting)
        check("reconnected", "https://lifeos-topaz-chi.vercel.app:443/notes", loading: false, expired: true, expected: .connected)
        check("wrong origin", "https://lifeos-topaz-chi.vercel.app.example.com", loading: false, expired: true, expected: .reconnect)
        check("dev URL", "http://127.0.0.1:3000/login", loading: false, expired: false, expected: .connected, server: URL(string: "http://127.0.0.1:3000")!)
        check("local-only config unchanged", "capacitor://localhost/index.html", loading: false, expired: true, expected: .waiting, server: local)
    }
}
