import { ProviderError, validateProviderResult } from "./contracts.js";

const GREETING = /^(?:hi|hello|hey|السلام عليكم|سلام|هلا|أهلًا|اهلا|مرحبا|مرحباً|صباح الخير|مساء الخير)[.!؟\\s]*$/iu;
const HELP = /^(?:help|مساعدة|ساعدني|وش تقدر تسوي|ماذا تستطيع|كيف تستخدم)[.!؟\\s]*$/iu;
const IDENTITY = /^(?:who are you|what are you|من أنت|من انت|وش أنت|ما هذا المشروع|ما هو هذا المشروع)[.!؟\\s]*$/iu;
const THANKS = /^(?:thanks|thank you|شكرا|شكرًا|يعطيك العافية|مشكور)[.!؟\\s]*$/iu;
const GOODBYE = /^(?:bye|goodbye|مع السلامة|باي|إلى اللقاء)[.!؟\\s]*$/iu;
const SIMPLE_MATH = /^\\s*(-?\\d+(?:\\.\\d+)?)\\s*([+\\-×x*÷/])\\s*(-?\\d+(?:\\.\\d+)?)\\s*[؟?=]?\\s*$/u;

function getLastUserMessage(messages) {
  if (!Array.isArray(messages)) return "";
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === "user" && typeof messages[i]?.content === "string") {
      return messages[i].content.trim();
    }
  }
  return "";
}

function formatNumber(value) {
  if (!Number.isFinite(value)) return "النتيجة غير صالحة.";
  return String(Number(value.toPrecision(12)));
}

function answerSimpleMath(message) {
  const match = message.match(SIMPLE_MATH);
  if (!match) return null;
  const left = Number(match[1]);
  const right = Number(match[3]);
  const op = match[2];
  let result;
  switch (op) {
    case "+": result = left + right; break;
    case "-": result = left - right; break;
    case "*":
    case "x":
    case "×": result = left * right; break;
    case "/":
    case "÷":
      if (right === 0) return "لا يمكن القسمة على صفر.";
      result = left / right;
      break;
    default: return null;
  }
  return `النتيجة: ${formatNumber(result)}`;
}

/**
 * A tiny offline intent provider, not a general language model.
 * It handles a few explicit intents and declines unknown requests so the router
 * can fall through to a configured remote provider.
 */
export class LocalIntentProvider {
  constructor() {
    this.id = "local-intent";
    this.label = "Local lightweight intents";
    this.capabilities = ["chat", "text"];
  }

  isAvailable() {
    return true;
  }

  async generate({ messages }) {
    const message = getLastUserMessage(messages);
    let text = answerSimpleMath(message);

    if (text === null && GREETING.test(message)) {
      text = "وعليكم السلام! أنا النواة المحلية الخفيفة. أستطيع حاليًا الرد على التحيات وبعض الأوامر والحسابات البسيطة دون إنترنت.";
    } else if (text === null && HELP.test(message)) {
      text = "أعمل محليًا في نطاق محدود: التحيات، التعريف بالمشروع، الشكر، الوداع، والحسابات البسيطة. الأسئلة العامة تحتاج مزود ذكاء اصطناعي متصل.";
    } else if (text === null && IDENTITY.test(message)) {
      text = "أنا Independent AI Core، والنمط المحلي الحالي مجرد محرك نوايا بسيط، وليس نموذجًا لغويًا عامًا.";
    } else if (text === null && THANKS.test(message)) {
      text = "العفو، أنا هنا للمساعدة.";
    } else if (text === null && GOODBYE.test(message)) {
      text = "مع السلامة.";
    }

    if (text === null) {
      throw new ProviderError("The local intent engine does not recognize this request.", {
        provider: this.id,
        code: "local_intent_not_matched",
        retryable: true
      });
    }

    return validateProviderResult({ text, model: "rules-v0.1", usage: { local: true } }, this.id);
  }
}
