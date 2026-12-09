import type { Metadata } from "next";
import Link from "next/link";
import { Building2, LinkIcon } from "lucide-react";
import {
  formatJoinCode,
  joinPreview,
  normalizeJoinCode,
} from "../../../lib/join-links";

export const metadata: Metadata = {
  title: "Bliv medlem · Hittegodscentralen",
  // Each link belongs to one organisation and is only meant for the people it was sent to.
  robots: { index: false },
};

// Set these once the app is in the stores. Until then the page only explains what to do.
const APP_STORE_URL = process.env.NEXT_PUBLIC_APP_STORE_URL;
const PLAY_STORE_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL;

const storeLinkClass =
  "flex h-12 flex-1 items-center justify-center rounded-xl bg-brand-rust px-4 font-medium text-white transition-colors hover:bg-brand-rust/90";

// Where an organisation's join link lands when the phone doesn't open the app directly. Joining
// happens in the app, so this page shows the code and how to use it.
export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const { code: raw } = await params;
  const code = normalizeJoinCode(decodeURIComponent(raw));
  const preview = code
    ? await joinPreview(code)
    : ({ status: "invalid" } as const);

  if (!code || preview.status === "invalid") {
    return (
      <main className="flex-1 bg-zinc-100 px-4 py-16 sm:py-20">
        <div className="mx-auto max-w-md rounded-2xl border border-zinc-200/70 bg-white p-8 text-center">
          <LinkIcon size={36} className="mx-auto text-brand-rust" aria-hidden />
          <h1 className="mt-4 font-serif text-3xl font-bold text-brand-brown">
            Linket virker ikke
          </h1>
          <p className="mt-2 text-zinc-500">
            Linket er enten skrevet forkert eller erstattet af et nyt. Bed
            organisationen om det nye link.
          </p>
          <Link
            href="/"
            className="mt-6 flex h-12 items-center justify-center rounded-xl bg-brand-rust font-medium text-white transition-colors hover:bg-brand-rust/90"
          >
            Til forsiden
          </Link>
        </div>
      </main>
    );
  }

  const found = preview.status === "found" ? preview : null;
  const hasStoreLinks = Boolean(APP_STORE_URL || PLAY_STORE_URL);

  return (
    <main className="flex-1 bg-zinc-100 px-4 py-16 sm:py-20">
      <div className="mx-auto max-w-md rounded-2xl border border-zinc-200/70 bg-white p-6 text-center sm:p-8">
        {found?.logoUrl ? (
          // The logo is hosted by the app's backend, not in this site's image storage.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={found.logoUrl}
            alt=""
            className="mx-auto size-20 rounded-2xl border border-zinc-200/70 object-contain"
          />
        ) : (
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-brand-gold/25 text-brand-brown">
            <Building2 size={30} aria-hidden />
          </span>
        )}
        <h1 className="mt-5 font-serif text-3xl font-bold text-brand-brown">
          {found ? `Bliv medlem af ${found.name}` : "Bliv medlem i appen"}
        </h1>
        <p className="mt-2 text-zinc-500">
          {found
            ? `Du bliver medlem af ${found.name} i Hittegodscentralen-appen med koden herunder.`
            : "Du bliver medlem af organisationen i Hittegodscentralen-appen med koden herunder."}
        </p>

        <p className="mt-6 text-sm font-medium uppercase tracking-[0.18em] text-brand-rust">
          Din kode
        </p>
        <p className="mt-2 rounded-xl bg-zinc-100 px-4 py-4 font-mono text-3xl font-semibold tracking-widest text-brand-black select-all">
          {formatJoinCode(code)}
        </p>

        <ol className="mt-6 list-decimal space-y-2 pl-5 text-left text-zinc-600">
          <li>
            Hent Hittegodscentralen-appen, og log ind eller opret en bruger.
          </li>
          <li>
            Åbn{" "}
            <span className="font-medium text-brand-black">
              Mine organisationer
            </span>
            , og tryk{" "}
            <span className="font-medium text-brand-black">
              Tilmeld med kode
            </span>
            .
          </li>
          <li>Skriv koden, og tryk Tilmeld.</li>
        </ol>

        {hasStoreLinks && (
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            {APP_STORE_URL && (
              <a href={APP_STORE_URL} className={storeLinkClass}>
                Hent i App Store
              </a>
            )}
            {PLAY_STORE_URL && (
              <a href={PLAY_STORE_URL} className={storeLinkClass}>
                Hent i Google Play
              </a>
            )}
          </div>
        )}

        <p className="mt-6 text-sm text-zinc-500">
          Har du allerede appen? Åbn linket igen på din telefon, eller skriv
          koden i appen.
        </p>
      </div>
    </main>
  );
}
