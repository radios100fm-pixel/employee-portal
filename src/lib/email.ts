import "server-only";
import { hasRealEmail } from "./types";
import nodemailer from "nodemailer";

type Mail = {
  to: string | string[];
  subject: string;
  html: string;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
  replyTo?: string;
};

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;

function getTransport() {
  if (!process.env.SMTP_HOST) return null;
  transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 465),
    secure: Number(process.env.SMTP_PORT || 465) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transport;
}

/** The name employees see is set here; only the address comes from the settings. */
function sender() {
  const from = process.env.MAIL_FROM || process.env.SMTP_USER || "";
  return { name: "הקונסולה", address: from.match(/<([^<>]+)>/)?.[1] ?? from };
}

/** Sends an email. Without SMTP settings it only logs, so local development works. Never throws. */
export async function sendMail(mail: Mail): Promise<boolean> {
  // Employees added without an email have a placeholder address: never send to it.
  const to = (Array.isArray(mail.to) ? mail.to : [mail.to]).filter(hasRealEmail);
  if (to.length === 0) return false;
  mail = { ...mail, to };
  const t = getTransport();
  if (!t) {
    console.log("[email skipped: no SMTP]", mail.to, mail.subject);
    return false;
  }
  try {
    await t.sendMail({
      from: sender(),
      ...mail,
      html: wrap(mail.html),
    });
    return true;
  } catch (e) {
    console.error("[email failed]", mail.subject, e);
    return false;
  }
}

export const appUrl = (path: string) => `${process.env.APP_URL?.replace(/\/$/, "") ?? "http://localhost:3000"}${path}`;

export function button(href: string, label: string, color = "#e11d48") {
  return `<a href="${href}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:700">${label}</a>`;
}

function wrap(body: string) {
  return `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;color:#111827;line-height:1.6;max-width:560px">${body}
<p style="color:#9ca3af;font-size:12px;margin-top:28px">הקונסולה · 100FM · 91FM · 89.1FM</p></div>`;
}

export function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
