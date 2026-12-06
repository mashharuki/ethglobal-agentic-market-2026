import { Flex, Text, Wrapper } from "lism-css/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { LangSwitch, useI18n } from "../i18n/I18n.tsx";
import type { MessageKey } from "../i18n/ja.ts";

type Page = "home" | "author" | "buyer" | "other";

const NAV: { href: string; label: MessageKey; page?: Page }[] = [
  { href: "./#articles", label: "nav.articles" },
  { href: "./#resolve", label: "nav.resolve" },
  { href: "./#transactions", label: "nav.transactions" },
  { href: "?buyer", label: "nav.buyer", page: "buyer" },
  { href: "?author=new", label: "nav.post", page: "author" },
];

function SiteMenu({ active }: { active: Page }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  return (
    <div ref={menu} className="c--siteMenu">
      <button
        ref={trigger}
        type="button"
        className="c--menuTrigger"
        aria-label={t("nav.menu")}
        aria-controls="site-menu-panel"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        >
          <path d={open ? "m6 6 12 12M18 6 6 18" : "M3 6h18M3 12h18M3 18h18"} />
        </svg>
      </button>
      <div className="c--menuPanel" id="site-menu-panel" hidden={!open}>
        <nav className="c--siteHeader_nav" aria-label={t("nav.label")}>
          {NAV.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-current={item.page === active ? "page" : undefined}
              onClick={(event) => {
                if (item.page === "buyer" && active === "buyer") event.preventDefault();
                setOpen(false);
              }}
            >
              {t(item.label)}
            </a>
          ))}
        </nav>
        <LangSwitch />
      </div>
    </div>
  );
}

export function SiteShell({ active = "other", children }: { active?: Page; children: ReactNode }) {
  const { t, rich } = useI18n();
  return (
    <>
      <header className="c--siteHeader">
        <Wrapper className="c--wrap" contentSize="l">
          <div className="c--masthead">
            <a className="c--siteHeader_brand" href="./" aria-label={t("brand.aria")}>
              <img src="/fetchdog-schnauzer.svg" alt="" width="40" height="40" />
              <b>FetchDog</b>
            </a>
            <SiteMenu active={active} />
          </div>
        </Wrapper>
      </header>

      <Wrapper className="c--wrap" contentSize="l" py="30">
        <main>{children}</main>
      </Wrapper>

      <footer className="c--siteFooter">
        <Wrapper className="c--wrap" contentSize="l" py="25">
          <Flex g="20" fxw="wrap" jc="between" ai="center">
            <b>FetchDog</b>
            <Text fz="xs">
              {rich("footer.testnet", undefined, {
                hs: (children) => (
                  <a href="https://hashscan.io/testnet" target="_blank" rel="noreferrer noopener">
                    {children}
                  </a>
                ),
              })}
            </Text>
          </Flex>
        </Wrapper>
      </footer>
    </>
  );
}
