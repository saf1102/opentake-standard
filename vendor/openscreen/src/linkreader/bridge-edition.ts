import type { BridgeEditionContext } from './bridge';
/** 录屏助手使用共有桥接的工程智能体设置。标准版移除口播落轨和私有语音识别。 */
export function installBridgeEdition({ electron }: BridgeEditionContext) {
  delete electron.publishToLinkReader;
  delete electron.stt;
}
