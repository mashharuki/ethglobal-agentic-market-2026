import { ArticleList } from "./articles/ArticleList.tsx";
import { useI18n } from "./i18n/I18n.tsx";
import { PublicTransactions } from "./receipt/PublicTransactions.tsx";
import { ResolvePage } from "./resolve/ResolvePage.tsx";
import { SiteShell } from "./ui/Shell.tsx";

// The live demo page (US5): no login. A short pitch, the articles for sale, a place to resolve a
// seller's name and ask its agent, and the purchases so far.

function Hero() {
  const { t } = useI18n();
  return (
    <section className="c--lead" aria-labelledby="lead-title">
      <div className="c--lead_copy">
        <div className="c--edition">
          ETHGlobal <span> / </span> Agentic Markets 2026
        </div>
        <h1 id="lead-title">
          {t("hero.h1a")}
          <br />
          <em>{t("hero.h1b")}</em>
        </h1>
        <p>{t("hero.lead")}</p>
        <a className="b--btn b--btn--gold" href="#articles">
          {t("hero.cta.articles")} <span aria-hidden="true">→</span>
        </a>
      </div>
      <img className="c--lead_art" src="/verification-slip.webp" width="1066" height="735" alt="" />
      <dl className="c--metrics">
        <div>
          <dt>{t("hero.metric.price")}</dt>
          <dd>
            0.01 <small>USDC</small>
          </dd>
        </div>
        <div>
          <dt>{t("hero.metric.decline")}</dt>
          <dd>0</dd>
        </div>
        <div>
          <dt>{t("hero.metric.checks")}</dt>
          <dd>3</dd>
        </div>
      </dl>
    </section>
  );
}

export function DemoPage() {
  return (
    <SiteShell active="home">
      <div className="c--index">
        <Hero />
        <section id="articles" aria-labelledby="articles-title">
          <ArticleList />
        </section>
        <section id="resolve" aria-labelledby="resolve-title">
          <ResolvePage />
        </section>
        <section id="transactions" aria-labelledby="tx-title">
          <PublicTransactions />
        </section>
      </div>
    </SiteShell>
  );
}
