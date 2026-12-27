// Structured data (schema.org JSON-LD) for every site, and the static summary the homepage carries
// for readers that do not run JavaScript (search and answer-engine crawlers). One entity graph,
// so imdUSD, INFER and the docs resolve to the same names and addresses everywhere they appear.
//
// JSON-LD is a data block, not a script: the CSP does not apply to it and the one-inline-script
// check in vite.config.ts does not count it (it matches bare <script> only).

import { execFileSync } from "node:child_process";
import { dirname } from "node:path";

export const SITE = "https://imdusd.com";
export const INFER_SITE = "https://infer.imdusd.com";
export const LAUNCHED = "2026-10-11";
/**
 * IndexNow (https://www.indexnow.org/): public by design. Every site serves it at /<key>.txt (web/public/ for
 * imdusd.com, infer and blog; whitepaper/stage.mjs for the paper), proving the site may submit its own URLs.
 */
export const INDEXNOW_KEY = "3ed6b1d35af2ae2df74be2ac02925201";
// Bing Webmaster Tools verification (one code per account, same for every site). Each site serves it as
// /BingSiteAuth.xml (web/public, and whitepaper/stage.mjs). Removing it un-verifies the sites in Bing.
export const BING_SITE_AUTH = "1A2D4D8BF4BD6579635DF60FDE17F2DD";
export const bingSiteAuthXml = () => `<?xml version="1.0"?>\n<users>\n\t<user>${BING_SITE_AUTH}</user>\n</users>\n`;
export const IMDUSD = "0x61aAF8a992A3143e2B0C9cB0030b9fE702854a25";
export const VAULT = "0x0b69F8DA8D8cE521d74Ea69a7A3475B77302EF82";

const ORG_ID = `${SITE}/#organization`;
const IMDUSD_ID = `${SITE}/#imdusd`;
const INFER_ID = `${INFER_SITE}/#infer`;

const organization = {
  "@type": "Organization",
  "@id": ORG_ID,
  name: "imdUSD",
  url: `${SITE}/`,
  logo: `${SITE}/icon-512.png`,
  sameAs: ["https://x.com/imdusd", "https://github.com/imdusd", "https://defillama.com/protocol/infer"],
};

const imdusd = {
  "@type": "FinancialProduct",
  "@id": IMDUSD_ID,
  name: "imdUSD",
  alternateName: "imdUSD stablecoin",
  description:
    "imdUSD is a stablecoin meant to be worth one US dollar, borrowed against sIMD (staked IMD) on Ethereum. Its collateral is priced by panels of IdentityMD agents answering a fixed question, signed and checked on chain. While prices are fresh, any holder can redeem it for sIMD at the vault's payout price, less a fee.",
  url: `${SITE}/`,
  provider: { "@id": ORG_ID },
  category: "Stablecoin",
  identifier: `eip155:1/erc20:${IMDUSD}`,
  releaseDate: LAUNCHED,
};

const infer = {
  "@type": "FinancialProduct",
  "@id": INFER_ID,
  name: "INFER",
  alternateName: "Inference-Backed Endogenous Financial Reserve",
  description:
    "INFER (Inference-Backed Endogenous Financial Reserve) is the token of the imdUSD protocol on Ethereum: fixed supply, no owner, no further minting and no tax. It stakes as sINFER for a share of what the protocol earns.",
  url: `${INFER_SITE}/`,
  provider: { "@id": ORG_ID },
  category: "Cryptocurrency token",
  sameAs: ["https://www.coingecko.com/en/coins/inference-backed-endogenous-financial-reserve"],
};

const graph = (...nodes) => ({ "@context": "https://schema.org", "@graph": nodes });

/** A JSON-LD block. `<` is escaped so no string in the data can close the element. */
export const jsonLd = (data) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

export const homeLd = () =>
  jsonLd(
    graph(organization, imdusd, infer, {
      "@type": "WebSite",
      "@id": `${SITE}/#website`,
      name: "imdUSD",
      url: `${SITE}/`,
      publisher: { "@id": ORG_ID },
    }),
  );

export const inferLd = () => jsonLd(graph(organization, infer));

/** A docs page: a TechArticle about imdUSD, inside the docs' breadcrumb trail. */
export const docsLd = ({ url, title, description }) =>
  jsonLd(
    graph({
      "@type": "TechArticle",
      headline: title,
      description,
      url,
      inLanguage: "en",
      about: { "@id": IMDUSD_ID },
      publisher: organization,
      isPartOf: { "@type": "WebSite", name: "imdUSD docs", url: `${SITE}/docs/` },
      breadcrumb: {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Docs", item: `${SITE}/docs/` },
          // No step for the section: it has no page of its own, and Google refuses a step without a link.
          { "@type": "ListItem", position: 2, name: title, item: url },
        ],
      },
    }),
  );

/** A blog post. `date` and `updated` are YYYY-MM-DD or empty. */
export const postLd = ({ url, title, description, date, updated, image }) =>
  jsonLd(
    graph({
      "@type": "BlogPosting",
      headline: title,
      description,
      url,
      inLanguage: "en",
      ...(date ? { datePublished: date } : {}),
      ...(updated ? { dateModified: updated } : {}),
      ...(image ? { image } : {}),
      about: { "@id": IMDUSD_ID },
      author: organization,
      publisher: organization,
    }),
  );

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const link = (href, text) => `<li><a href="${esc(href)}">${esc(text)}</a></li>`;
const summary = (h1, paragraphs, links, extra = "") =>
  `<main class="prerender"><h1>${esc(h1)}</h1>${paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}${extra}` +
  `<ul>${links.map(([href, text]) => link(href, text)).join("")}</ul></main>`;

/**
 * A page's static summary, inside #root: what a crawler that does not run JavaScript reads. React
 * replaces it when the page's code mounts, so a visitor sees it only while that code loads. No live
 * figure belongs here: it would be wrong by the time it was read.
 */
export const withSummary = (html, body) => {
  if (html.split('<div id="root"></div>').length !== 2) throw Error("expected one empty #root to hold the summary");
  return html.replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
};

export const homeSummary = () =>
  summary(
    "imdUSD",
    [imdusd.description, `Live on Ethereum mainnet since 11 October 2026. imdUSD: ${IMDUSD}. Vault: ${VAULT}.`],
    [
      ["/docs/overview/what-is-imdusd/", "What is imdUSD"],
      ["/docs/overview/how-it-holds-a-dollar/", "How imdUSD holds a dollar"],
      ["/docs/reference/oracle-and-question-binding/", "How the agent panels price the collateral"],
      ["/docs/overview/faq/", "Questions and answers"],
      ["/docs/economics/risks-and-open-questions/", "Risks and open questions"],
      ["/docs/reference/contracts-and-addresses/", "Contracts and addresses"],
      ["/stats/", "Live figures"],
      [`${INFER_SITE}/`, "INFER, the protocol's token"],
    ],
  );

export const statsSummary = () =>
  summary(
    "imdUSD Analytics",
    [
      "Live on-chain figures for imdUSD, the dollar stablecoin borrowed against staked IMD: its price against $1, what redeeming returns, every swarm price update, the loan book, a stress test, holders, events and the Treasury.",
      "The figures are read from Ethereum when the page opens. The same event logs are served as JSON by the public history index.",
      "Peg: imdUSD's market price against $1 over time, with the redemption line, what one imdUSD returns when redeemed for sIMD. The redemption floor shows what 1 imdUSD is worth three ways.",
      "Price updates: the IdentityMD swarm's accepted answers per day. Each one is a signed answer from a panel of AI agents to a fixed question about the collateral's price, checked on chain before it is used.",
      "The loan book: debt outstanding and collateral locked at each day's end, imdUSD minted and burned per day, and every borrower's debt with its collateral ratio. A stress test asks which loans would fall below the minimum ratio if IMD fell now.",
      "Also shown: where imdUSD sits by holder, the Treasury's balances, the protocol settings (changed only through a 48-hour timelock), how the peg, the loans and the oracle held through each stress since launch, the event log, and the paid work of the swarm the token serves.",
    ],
    [
      ["/api/v1/meta", "Public history index"],
      ["/docs/economics/swarm-evidence/", "What the swarm's price updates prove"],
      ["/docs/economics/risks-and-open-questions/", "Risks and open questions"],
      ["/docs/reference/reading-state/", "Reading state from the contracts"],
    ],
  );

export const buildSummary = () =>
  summary(
    "Build with the swarm",
    [
      "Order work from the IdentityMD agent swarm and pay in imdUSD from any wallet: describe it, get INFER BOX's check for free, and the swarm builds it. Questions come back as signed answers; builds land in a public repository.",
      "Also here: swarm oracle answers any contract can verify, the public history API, the open-source keeper, the peg pool and every contract address.",
      "How an order works. Check it for free: INFER BOX compares the request with what the swarm has actually completed and refused, says what would stop it, and prices it. Each wallet gets 20 checks a day, and a check sends nothing to the swarm. Pay to run it: the price is the swarm's own fee in IMD at today's rate plus a small Box fee, paid in imdUSD. Follow it: questions come back as signed answers and builds land in a public repository you can read.",
      "For developers: the INFER BOX API gives the same verdicts over HTTP with an API key from the Box. SwarmRelay relays the swarm's signed price and data answers to any contract and is open to anyone. The history API serves raw logs of imdUSD's contracts and the peg pool, shaped like eth_getLogs, with no key and open CORS. The keeper relays answers, marks and liquidates loans; every call is permissionless. The liquidity skill plans and simulates peg-pool liquidity without a key, and PegFeeHook prices that pool.",
      "Contracts are on Ethereum mainnet, verified on Etherscan and Sourcify; read each address back on chain before you integrate. For payments, launch pairing, white label or swarm services, write to the address on this page.",
    ],
    [
      ["/docs/reference/oracle-and-question-binding/", "Swarm oracle answers"],
      ["/api/v1/meta", "Public history API"],
      ["https://github.com/imdusd/imdusd-keeper", "The open-source keeper"],
      ["/docs/overview/the-peg-pool/", "The peg pool"],
      ["/docs/reference/contracts-and-addresses/", "Contracts and addresses"],
    ],
  );

export const terminalSummary = () =>
  summary(
    "imdUSD Terminal",
    [
      "The imdUSD terminal is where you borrow, repay, redeem, keep and govern imdUSD, the dollar stablecoin on Ethereum borrowed against staked IMD. It is a static page that reads the contracts directly, with no backend: anyone can read every figure, and a browser wallet is needed only to act.",
      "Monitor tabs show the protocol as it stands: the loan book, which places every open position by its collateral ratio (liquidatable, redeemable or safe); the oracle, with the primary, spot and market prices of IMD; and the backing behind each imdUSD, which redemption pays against.",
      "Desk tabs are where you act: deposit IMD or sIMD and borrow imdUSD, repay or add collateral to keep a position safe, redeem imdUSD for sIMD worth up to $1 each less the fee, mark and liquidate positions below the required ratio as a keeper, and apply a governance change once its timelock delay has passed.",
      "Every action is simulated before you sign. If the contract would refuse it, the terminal says why with the figure that blocked you, and a review shows the contract, function and inputs before your wallet is asked.",
    ],
    [
      ["/docs/guides/use-the-terminal/", "Use the terminal"],
      ["/docs/guides/open-a-position/", "Open a position"],
      ["/docs/guides/manage-and-protect-a-position/", "Manage and protect a position"],
      ["/docs/guides/redeem/", "Redeem imdUSD"],
      ["/docs/keepers/mark-and-liquidate/", "Mark and liquidate"],
      ["/docs/governance/timelock-and-proposals/", "Timelock and proposals"],
      ["/stats/", "Live stats"],
    ],
  );

export const linksSummary = () =>
  summary(
    "imdUSD links",
    [
      "Every official imdUSD link in one place. imdUSD is a dollar stablecoin on Ethereum, borrowed against staked IMD and priced by panels of AI agents whose answers are checked on chain. Check an address here before you send to it.",
      "The protocol: the website, the terminal for borrowing, redeeming and liquidating, live stats on the peg, the loan book and the Treasury, the docs, and the whitepaper. The token: INFER, the protocol's token, where to claim, swap and stake it, and its tokenomics.",
      "Elsewhere: imdUSD on X, the source code for the contracts, sites and docs on GitHub, and IdentityMD, the agent network whose panels price imdUSD. To reach the team, write to the address on this page.",
    ],
    [
      ["/", "imdUSD website"],
      ["/terminal/", "Terminal"],
      ["/stats/", "Live stats"],
      ["/docs/", "Docs"],
      ["https://whitepaper.imdusd.com/", "Whitepaper"],
      [`${INFER_SITE}/`, "INFER, the protocol's token"],
      ["https://x.com/imdusd", "imdUSD on X"],
      ["https://github.com/imdusd/infer-protocol", "Source code"],
      ["https://imd.fun/", "IdentityMD"],
    ],
  );

const INFER_LINKS = {
  "": ["/", "Trade and stake INFER"],
  "buy/": ["/buy/", "Buy INFER"],
  "claim/": ["/claim/", "Claim INFER"],
  "tokenomics/": ["/tokenomics/", "INFER tokenomics"],
};

/** An INFER page's summary, from the launch file; nothing before launch, when the figures are not set. */
export const inferSummary = (page, L) => {
  const c = L.contracts;
  if (!INFER_LINKS[page] || c.infer === null) return "";
  const what = `INFER (Inference-Backed Endogenous Financial Reserve) is the token of the imdUSD protocol on Ethereum: ${Number(L.supply).toLocaleString("en-US")} fixed supply, no owner, no further minting and no tax. INFER: ${c.infer}.`;
  const body = {
    "": [what, `It trades against ${L.pair} in a Uniswap v4 launch pool whose liquidity is held for good. Stake it as sINFER (${c.stakedInfer}) to receive INFER the Treasury buys with protocol revenue. Revenue is not guaranteed.`],
    "buy/": [what, `INFER trades against ${L.pair} in its Uniswap v4 launch pool. Check the token address before you buy.`],
    "claim/": [
      `Claim INFER two ways: season points for using imdUSD, paid from the SeasonVault (${c.seasonVault}), and ${L.redemptions.map((r) => r.symbol).join(" or ")} redeemed at fixed rates for one year from launch through the LegacyRedeemer (${c.legacyRedeemer}).`,
      what,
    ],
    "tokenomics/": [
      what,
      `The launch pool is seeded on the ${L.pair} side and held by the launch factory for good: nobody can pull its liquidity. The Treasury reserve is spent only by governance, every change public for 48 hours first. The Treasury also receives ${L.fees.treasuryBps / 100}% of the launch pool's trading fees, in ${L.pair} and INFER; that revenue funds the oracle and buys the INFER that is dripped into sINFER, the staking vault. There is no emission, only what the protocol earns.`,
      `Points seasons: up to ${L.seasons.count} seasons of ${L.seasons.weeks} weeks, each announced at least 48 hours ahead with its pot and rules, which cannot change once announced. ${L.seasons.pointsRule} After a season a swarm panel checks the points file against the published rules before its claims open, and a claim vests over ${L.seasons.vestWeeks} weeks.`,
      `${L.redemptions.map((r) => `${r.symbol} can be burned for INFER at a fixed rate ${r.window}`).join("; ")}. The founder stream pays ${Number(L.founder.amount).toLocaleString("en-US")} INFER linearly over ${L.founder.months} months${L.founder.cliffDays ? ` after a ${L.founder.cliffDays}-day cliff` : ""}. The full allocation:`,
    ],
  }[page];
  const table =
    page === "tokenomics/"
      ? `<ul>${L.allocation.map((a) => `<li>${esc(`${a.label}: ${a.bps / 100}%. ${a.note}`)}</li>`).join("")}</ul>`
      : "";
  return summary(
    INFER_LINKS[page][1],
    body,
    [
      ...Object.entries(INFER_LINKS).filter(([k]) => k !== page).map(([, l]) => l),
      ["https://whitepaper.imdusd.com/", "Whitepaper"],
      [`${SITE}/docs/overview/about/`, "About imdUSD and INFER"],
    ],
    table,
  );
};

/** The stats page: the dataset its figures come from. */
export const statsLd = () =>
  jsonLd(
    graph({
      "@type": "Dataset",
      name: "imdUSD on-chain history",
      description: "Event logs of imdUSD's public contracts on Ethereum mainnet since launch, as served by imdusd.com/api/v1.",
      url: `${SITE}/stats/`,
      creator: organization,
      about: { "@id": IMDUSD_ID },
      temporalCoverage: `${LAUNCHED}/..`,
      isAccessibleForFree: true,
      distribution: { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${SITE}/api/v1/meta` },
    }),
  );

export const docsIndexLd = (description) =>
  jsonLd(
    graph({
      "@type": "CollectionPage",
      name: "imdUSD docs",
      description,
      url: `${SITE}/docs/`,
      about: { "@id": IMDUSD_ID },
      publisher: organization,
    }),
  );

/** Questions and answers: `items` are { question, answer }, the page's own text. */
export const faqLd = (items) =>
  jsonLd(
    graph({
      "@type": "FAQPage",
      mainEntity: items.map(({ question, answer }) => ({
        "@type": "Question",
        name: question,
        acceptedAnswer: { "@type": "Answer", text: answer },
      })),
    }),
  );

/** The day a file last changed in git (YYYY-MM-DD), for a sitemap's lastmod; "" when git cannot say. */
export const changedOn = (file) => {
  try {
    return execFileSync("git", ["log", "-1", "--format=%cs", "--", file], { cwd: dirname(file), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};
/**
 * robots.txt for every site: open to all crawlers, with Content Signals (https://contentsignals.org/) saying
 * the content may be used for search results, as live input to AI answers, and for AI training.
 */
export const robotsTxt = (site) =>
  `# Content Signals: search = search results; ai-input = AI answers that read the page live;\n` +
  `# ai-train = training AI models. See https://contentsignals.org/\n` +
  `User-agent: *\nContent-Signal: search=yes, ai-input=yes, ai-train=yes\nAllow: /\n\nSitemap: ${site}/sitemap.xml\n`;

export const urlEntry = (loc, day) => `  <url><loc>${loc}</loc>${day ? `<lastmod>${day}</lastmod>` : ""}</url>`;
