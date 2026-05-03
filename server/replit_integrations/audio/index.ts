/**
 * server/replit_integrations/audio/index.ts
 *
 * Replit AI Integrations: audio module entrypoint (TTS/STT routes).
 */

export { registerAudioRoutes } from "./routes";
export {
  openai,
  detectAudioFormat,
  convertToWav,
  ensureCompatibleFormat,
  type AudioFormat,
  voiceChat,
  voiceChatStream,
  textToSpeech,
  textToSpeechStream,
  speechToText,
  speechToTextStream,
} from "./client";
