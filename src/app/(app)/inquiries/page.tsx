import { redirect } from "next/navigation";

/** Inquiries now live in the "משימות ובירורים" page. */
export default function InquiriesPage() {
  redirect("/tasks?tab=inquiries");
}
