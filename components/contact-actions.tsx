import { Mail, MessageCircle, Phone } from "lucide-react";
import { normalizePhoneNumber } from "@/lib/crm/contact-links";

export default function ContactActions({ phone, whatsapp, email }: { phone?: string; whatsapp?: string; email?: string }) {
  const number = normalizePhoneNumber(phone || whatsapp || "");
  const whatsappNumber = normalizePhoneNumber(whatsapp || phone || "");
  const address = email?.trim();

  return <span className="contact-actions">
    {number && <a href={`tel:${number.tel}`} aria-label={`Call ${phone || whatsapp}`}><Phone size={13} />{phone || whatsapp}</a>}
    {whatsappNumber && <a href={`https://wa.me/${whatsappNumber.whatsapp}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${whatsapp || phone}`}><MessageCircle size={13} />WhatsApp</a>}
    {address && <a href={`mailto:${encodeURIComponent(address).replace(/%40/gi, "@")}`} aria-label={`Email ${address}`}><Mail size={13} />{address}</a>}
    {!number && !whatsappNumber && !address && <span>—</span>}
  </span>;
}
