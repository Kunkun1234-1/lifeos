/**
 * https callback landing for the iOS OAuth hand-off. In the app this URL is
 * intercepted by ASWebAuthenticationSession before it renders; the ticket is
 * only ever inside the redirect Location, never on this page.
 */
export default function NativeAuthCallbackPage() {
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-[#f7f7ed] px-6 text-center text-sm text-[#65736c]">
      请返回 LifeOS App 完成登录
    </div>
  );
}
