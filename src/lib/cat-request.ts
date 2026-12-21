import { api } from "./fetcher";
import type { CatConversation, DeviceAnswer, DeviceModel, DevicePrompt, LibraryQuery } from "./ai-types";
import { getDesktopBridge } from "./desktop-bridge";

type Send = { id?: string; personal: boolean; revision: number } &
  ({ question: string; noteId?: string } | { library: LibraryQuery });
const path = "/api/ai/conversations";

export async function sendCatRequest(request: Send, config?: DeviceModel): Promise<CatConversation> {
  if (!config || "library" in request) return api(path, { method: "POST", json: request });

  const bridge = getDesktopBridge();
  if (!bridge?.assistantComplete) throw new Error("请在新版 LifeOS 桌面端使用此模型。");
  const answers: DeviceAnswer[] = [];
  // A 202 contains one scoped inference request. Only the final response
  // contains a saved turn. A failed prompt must never use a different model.
  for (;;) {
    const result = await api<CatConversation | { devicePrompt: DevicePrompt }>(path, {
      method: "POST", json: { ...request, device: { ...config, answers } },
    });
    if (!("devicePrompt" in result)) return result;
    if (answers.length >= 8) throw new Error("查询步骤过多，请把问题拆成两步再试。");
    const reply = await bridge.assistantComplete(result.devicePrompt);
    if (!reply.answer || reply.answer.tag !== result.devicePrompt.tag) {
      throw new Error(reply.error || "桌面端连接中断，请重新选择模型。");
    }
    answers.push({ tag: reply.answer.tag, content: reply.answer.content, observedAt: result.devicePrompt.observedAt });
  }
}
