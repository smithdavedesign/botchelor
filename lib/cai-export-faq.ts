import { CAI_QUOTES } from "./cai-guide";
import { english, type T } from "./i18n/translate";

/**
 * The export reader's questions (app/tools/character-ai-export), word for word on the page and in its FAQPage data.
 * What the file holds isn't Character.AI's to quote (it doesn't say): it's what people who opened theirs have described,
 * and the answer says so.
 */
export function caiExportFaq(t: T = english): { q: string; a: string }[] {
  return [
    {
      q: t("What's the password for my Character.AI export?"),
      a: t("Usually the email address of your Character.AI account, in small letters. If you signed in with Apple and hid your email, it's the address Apple made for you, ending in privaterelay.appleid.com."),
    },
    {
      q: t("Why won't the ZIP open on my computer?"),
      a: t("It's locked with a password, and some computers' own unzip never asks for one, or can't read that kind of lock. This page can."),
    },
    {
      q: t("What's inside it?"),
      a: t("From what people have found in theirs: the characters they made, with their greetings and definitions, and the text of their chats. It doesn't say which character a chat was with, or who wrote each line, so this page works out what it can, and you can put right the rest. There are no pictures in it, and a long chat can be missing some of its messages."),
    },
    {
      q: t("Is my file uploaded anywhere?"),
      a: t("No. Your browser reads it, on your device. We count things like a file being opened and how many chats and messages it had, never a word of them. If you choose to bring someone here, the next page shows you what comes along before anything is sent."),
    },
    {
      q: t("My download link has expired. What now?"),
      a: t("Ask for a new export. Character.AI's help page says “{link}”, and that “{time}”, so ask early and download it the day it comes.", { link: CAI_QUOTES.exportLink, time: CAI_QUOTES.exportTime }),
    },
  ];
}
