// imdusd.com/deposits: an X player card (and a page of its own anywhere else) charting the sIMD deposited in the
// imdUSD v1 vault since launch. X shows it live inside a post in a 600 × 400 frame; it also has to work at
// 480 × 480 and on a phone. Its own look, not the site's: one dark gold terminal on a drifting field of gold dust,
// a music loop behind a sound toggle (off until tapped), and one mark, INFER's, in gold, linking to the stats page.
// It opens on the bare prompt (no hint: the blinking cursor is the invitation): the data is read in the background at once, and shown only when the viewer runs the
// command (Enter, Space, or a tap anywhere on the terminal), as a short terminal sequence (~1 s; instant under
// prefers-reduced-motion). Once run it stays run. The music is never tied to the run.
// Data: deposits-data.ts (the public history index + two eth_calls). Inside a frame every link opens a new tab
// rather than navigating X's iframe; the Worker (worker/index.js) lets x.com frame this route and no other.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import favicon from "../public/favicon.svg?raw";
import "./deposits.css";
import { readCollateral, shares, windowOf, type Collateral, type Point } from "./deposits-data";
import { createLoop, startField } from "./deposits-fx";

/** INFER's mark: the favicon's own pixels (as on infer.imdusd.com, infer/ui.tsx Mark), drawn here in gold. */
const MARK = favicon.match(/<g style="fill:var\(--text\)">(.*?)<\/g>/)?.[1] ?? "";

const RANGES = [
  { days: 7, label: "7D" },
  { days: 30, label: "30D" },
  { days: 0, label: "ALL" },
] as const;
const REFRESH_MS = 5 * 60_000;
const STATS = "https://imdusd.com/stats/";
const out = { target: "_blank", rel: "noopener noreferrer" } as const;

const whole = (v: number) => Math.round(v).toLocaleString("en-US");
const two = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const axis = (v: number) => (v >= 1000 ? `${+(v / 1000).toFixed(v >= 100_000 ? 0 : 1)}k` : whole(v));
const day = (t: number) => new Date(t * 1000).toISOString().slice(5, 10).replace("-", "/");
const stamp = (t: number) => new Date(t * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";

type Load = { state: "loading" } | { state: "ready"; data: Collateral } | { state: "failed"; error: string };
/** idle: the bare prompt; running: the output lines, waiting for the data if it is not in yet; done: the readout. */
type Phase = "idle" | "running" | "done";
const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const VAULT_SHORT = "0x0b69…EF82";
/** A click on these is theirs (the mark, the sound, the ranges, the link), never a run. */
const OWN_CLICK = "a, button, .cc-plot";

export function Deposits() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [days, setDays] = useState<number>(7);
  const busy = useRef(false);
  const refresh = useCallback(async (shown: boolean) => {
    if (busy.current) return;
    busy.current = true;
    if (shown) setLoad({ state: "loading" });
    try {
      const data = await readCollateral();
      setLoad({ state: "ready", data });
    } catch (e) {
      // A refresh that fails keeps what is on screen; only a first read (or a retry) shows the failure.
      setLoad((old) =>
        old.state === "ready" && !shown ? old : { state: "failed", error: e instanceof Error ? e.message : String(e) },
      );
    } finally {
      busy.current = false;
    }
  }, []);
  useEffect(() => {
    void refresh(true);
    const id = setInterval(() => document.visibilityState === "visible" && void refresh(false), REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const [phase, setPhase] = useState<Phase>("idle");
  const [step, setStep] = useState(0);
  const prompt = useRef<HTMLHeadingElement>(null);
  const run = useCallback(() => {
    if (phase === "done") return;
    // A failed read is retried by running again, as the error line says.
    if (load.state === "failed") void refresh(true);
    setPhase("running");
  }, [phase, load.state, refresh]);
  // The prompt takes the focus where the page may (a frame often may not), so Enter runs it at once.
  useEffect(() => prompt.current?.focus({ preventScroll: true }), []);
  // Enter runs it from anywhere while it has not run, focus or not (X's frame rarely gives the prompt the focus).
  useEffect(() => {
    if (phase === "done") return;
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Enter" || e.defaultPrevented || (e.target as Element | null)?.closest?.(OWN_CLICK)) return;
      e.preventDefault();
      run();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [phase, run]);
  // The run: once the data is in, two output lines ~0.3 s apart, then the readout (all at once under reduced motion).
  useEffect(() => {
    if (phase !== "running" || load.state !== "ready") return;
    if (reducedMotion()) {
      setStep(2);
      setPhase("done");
      return;
    }
    setStep(1);
    const a = setTimeout(() => setStep(2), 280);
    const b = setTimeout(() => setPhase("done"), 640);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [phase, load.state]);

  const data = load.state === "ready" ? load.data : undefined;
  const view = useMemo(() => (data?.points ? windowOf(data.points, days) : undefined), [data, days]);
  const now = data ? shares(data.head.shares) : undefined;
  // Since launch the vault started empty: a change from (next to) nothing reads "from 0", not a huge percentage.
  const base = view ? shares(view.base.shares) : undefined;
  const change = now !== undefined && base !== undefined && base >= 1 ? ((now - base) / base) * 100 : undefined;
  const changeLabel = days ? `${days}D change` : "Since launch";

  return (
    <div
      className={`cc cc-${phase}`}
      onClick={(e) => phase !== "done" && !(e.target as Element).closest(OWN_CLICK) && run()}
    >
      <Field />
      <div className="cc-bar">
        <a className="cc-mark" href={STATS} {...out} aria-label="INFER: open imdusd.com stats in a new tab">
          <svg
            viewBox="0 0 16 16"
            width="22"
            height="22"
            shapeRendering="crispEdges"
            aria-hidden="true"
            focusable="false"
          >
            <g fill="currentColor" dangerouslySetInnerHTML={{ __html: MARK }} />
          </svg>
          INFER
        </a>
        <span className="cc-path">imdUSD v1 vault · mainnet</span>
        <Sound />
      </div>
      <main className="cc-body">
        <h1
          className="cc-prompt"
          ref={prompt}
          tabIndex={phase === "done" ? -1 : 0}
          role={phase === "done" ? undefined : "button"}
          aria-label={phase === "done" ? undefined : "Run vault.collateral"}
          onKeyDown={(e) => {
            if (phase !== "done" && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              run();
            }
          }}
        >
          $ <b>vault.collateral</b> --token sIMD --since launch
          {phase !== "done" && <span className="cc-cur" aria-hidden="true" />}
        </h1>
        {phase === "running" && (
          <div className="cc-out" role="log" aria-live="polite">
            <p>
              reading vault {VAULT_SHORT}
              {data && step >= 1 ? (
                <>
                  {" "}
                  · block {data.head.block.toLocaleString("en-US")} <span className="cc-ok">✓</span>
                </>
              ) : load.state === "failed" ? (
                <span className="cc-err"> ✗</span>
              ) : (
                <span className="cc-spin" aria-label="waiting" />
              )}
            </p>
            {data && step >= 2 && (
              <p>
                rebuilding history…{" "}
                {data.points ? (
                  <span className="cc-ok">ok · {data.points.length} points</span>
                ) : (
                  <span className="cc-err">unavailable · live amount only</span>
                )}
              </p>
            )}
            {load.state === "failed" && (
              <>
                <p className="cc-err">error: couldn't reach Ethereum ({load.error})</p>
                <p className="cc-hint">press enter ↵ or tap to retry</p>
              </>
            )}
          </div>
        )}
        {phase === "done" && (
          <div className="cc-result">
            <div className="cc-readout">
              <div className="cc-big" aria-live="polite">
                {now === undefined ? "–" : whole(now)}
                <small>sIMD locked</small>
              </div>
              <div className="cc-stat">
                <span className="cc-k">≈ IMD</span>
                <span className="cc-v">{data ? whole(now! * data.head.imdPerShare) : "–"}</span>
              </div>
              <div className="cc-stat">
                <span className="cc-k">{changeLabel}</span>
                <span className="cc-v">
                  {change === undefined ? (
                    <span className="cc-pill">{view && base !== undefined && base < 1 ? "from 0" : "–"}</span>
                  ) : (
                    <span className={`cc-pill ${change < 0 ? "down" : "up"}`}>
                      {change < 0 ? "▼ " : "▲ +"}
                      {change.toFixed(1)}%
                    </span>
                  )}
                </span>
              </div>
              <div className="cc-ranges" role="group" aria-label="Range">
                {RANGES.map((r) => (
                  <button key={r.label} type="button" aria-pressed={days === r.days} onClick={() => setDays(r.days)}>
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="cc-chart">
              {view ? (
                <Chart
                  points={view.points}
                  t0={view.t0}
                  t1={view.t1}
                  days={days}
                  imdPerShare={data!.head.imdPerShare}
                />
              ) : (
                <div className="cc-state">
                  {load.state === "loading" ? (
                    <span>Reading the vault…</span>
                  ) : (
                    <>
                      <span>
                        {load.state === "failed"
                          ? "Couldn't reach Ethereum just now."
                          : "The history couldn't be read just now; the amount above is live."}
                      </span>
                      <button type="button" onClick={() => void refresh(true)}>
                        Retry
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            <div className="cc-foot">
              <span>
                sIMD.balanceOf(vault)
                {data ? ` · block ${data.head.block.toLocaleString("en-US")} · ${stamp(data.head.t).slice(5)}` : ""}
              </span>
              <a href={STATS} {...out}>
                Open imdusd.com stats ↗
              </a>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

/** The gold dust behind the terminal (deposits-fx.ts). */
function Field() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => (ref.current ? startField(ref.current) : undefined), []);
  return <canvas className="cc-field" ref={ref} aria-hidden="true" />;
}

/** The music toggle: off on every visit until tapped. */
function Sound() {
  const loop = useRef<ReturnType<typeof createLoop>>(undefined);
  const [on, setOn] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => loop.current?.close(), []);
  const toggle = async () => {
    loop.current ??= createLoop();
    if (on) {
      loop.current.pause();
      setOn(false);
      return;
    }
    setOn(true);
    setFailed(false);
    try {
      await loop.current.play();
    } catch {
      setOn(false);
      setFailed(true);
    }
  };
  return (
    <button
      type="button"
      className={`cc-sound${on ? " on" : ""}`}
      aria-pressed={on}
      aria-label={on ? "Turn the music off" : "Turn the music on"}
      title={failed ? "The music could not play here" : on ? "Music on" : "Music off"}
      onClick={() => void toggle()}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
        {on ? (
          <>
            <path d="M16 9.5a3.5 3.5 0 0 1 0 5" />
            <path d="M18.5 7a7 7 0 0 1 0 10" />
          </>
        ) : (
          <path d="M16.5 9.5l5 5m0-5l-5 5" />
        )}
      </svg>
    </button>
  );
}

/** Round values for the y axis: steps of 1, 2, 2.5 or 5 × 10^n, about `count` of them, inside [lo, hi]. */
function niceTicks(lo: number, hi: number, count: number): number[] {
  const raw = (hi - lo) / Math.max(count, 1);
  if (!(raw > 0)) return [lo];
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(v);
  return out;
}

const PAD = { l: 44, r: 12, t: 10, b: 22 };
function Chart({
  points,
  t0,
  t1,
  days,
  imdPerShare,
}: {
  points: Point[];
  t0: number;
  t1: number;
  days: number;
  imdPerShare: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [hover, setHover] = useState<number | undefined>();
  useEffect(() => setHover(undefined), [days, points]);

  const { w, h } = size;
  const values = points.map((p) => shares(p.shares));
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (days) {
    const pad = (hi - lo) * 0.15 || hi * 0.05 || 1;
    lo = Math.max(0, lo - pad);
    hi += pad;
  } else {
    lo = 0;
    hi = hi * 1.06 || 1;
  }
  const span = Math.max(t1 - t0, 1);
  const xs = (t: number) => PAD.l + ((t - t0) / span) * Math.max(w - PAD.l - PAD.r, 1);
  const ys = (v: number) => h - PAD.b - ((v - lo) / (hi - lo)) * Math.max(h - PAD.t - PAD.b, 1);
  const ready = w > 0 && h > 0;

  let line = "";
  points.forEach((p, i) => {
    const x = xs(p.t).toFixed(1);
    const y = ys(values[i]).toFixed(1);
    line += i ? `H${x}V${y}` : `M${x},${y}`;
  });
  line += `H${xs(t1).toFixed(1)}`;
  const area = `${line}V${h - PAD.b}H${xs(points[0].t).toFixed(1)}Z`;
  const ticksX = w < 420 ? 3 : days === 7 ? 7 : 5;
  const ticksY = h < 170 ? 2 : 4;
  const last = points[points.length - 1];

  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const t = t0 + ((clientX - r.left - PAD.l) / Math.max(w - PAD.l - PAD.r, 1)) * span;
    let i = 0;
    for (let k = 0; k < points.length; k++) if (points[k].t <= t) i = k;
    setHover(i);
  };
  const onPointer = (e: PointerEvent<SVGSVGElement>) => pick(e.clientX);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const d = e.key === "ArrowLeft" ? -1 : 1;
      setHover((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length - 1) + (i === undefined ? 0 : d))));
    } else if (e.key === "Escape") setHover(undefined);
  };
  const hp = hover !== undefined ? points[hover] : undefined;
  const hx = hp ? xs(Math.max(hp.t, t0)) : 0;
  const hy = hp ? ys(shares(hp.shares)) : 0;

  return (
    <div
      className="cc-plot"
      ref={box}
      tabIndex={0}
      role="img"
      aria-label={`sIMD locked in the vault, ${days ? `last ${days} days` : "since launch"}: from ${whole(values[0])} to ${whole(values[values.length - 1])}. Use the arrow keys to read points.`}
      onKeyDown={onKey}
      onBlur={() => setHover(undefined)}
    >
      {ready && (
        <svg
          viewBox={`0 0 ${w} ${h}`}
          width={w}
          height={h}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={(e) => e.pointerType === "mouse" && setHover(undefined)}
        >
          <defs>
            <linearGradient id="cc-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e3b04b" stopOpacity=".36" />
              <stop offset="1" stopColor="#e3b04b" stopOpacity="0" />
            </linearGradient>
          </defs>
          {niceTicks(lo, hi, ticksY).map((v, i) => {
            const y = ys(v);
            return (
              <g key={`y${i}`}>
                <line className="cc-grid" x1={PAD.l} x2={w - PAD.r} y1={y} y2={y} />
                <text className="cc-label" x={PAD.l - 6} y={y + 4} textAnchor="end">
                  {axis(v)}
                </text>
              </g>
            );
          })}
          {Array.from({ length: ticksX + 1 }, (_, i) => {
            const t = t0 + (span * i) / ticksX;
            const x = xs(t);
            return (
              <g key={`x${i}`}>
                <line className="cc-grid dashed" x1={x} x2={x} y1={PAD.t} y2={h - PAD.b} />
                <text
                  className="cc-label"
                  x={x}
                  y={h - 6}
                  textAnchor={i === 0 ? "start" : i === ticksX ? "end" : "middle"}
                >
                  {day(t)}
                </text>
              </g>
            );
          })}
          {!days && t1 - 7 * 86_400 > t0 && (
            <rect
              className="cc-week"
              x={xs(t1 - 7 * 86_400)}
              y={PAD.t}
              width={xs(t1) - xs(t1 - 7 * 86_400)}
              height={h - PAD.t - PAD.b}
            />
          )}
          <path d={area} fill="url(#cc-fill)" />
          <path className="cc-line" d={line} />
          <circle className="cc-end" cx={xs(last.t)} cy={ys(shares(last.shares))} r={4} />
          <circle className="cc-ring" cx={xs(last.t)} cy={ys(shares(last.shares))} r={8} />
          {hp && (
            <>
              <line className="cc-cross" x1={hx} x2={hx} y1={PAD.t} y2={h - PAD.b} />
              <circle className="cc-dot" cx={hx} cy={hy} r={4} />
            </>
          )}
        </svg>
      )}
      {hp && (
        <div
          className={`cc-tip${hx > w / 2 ? " left" : ""}${hy < 70 ? " below" : ""}`}
          style={{ left: `${hx}px`, top: `${hy}px` }}
          role="status"
        >
          {stamp(hp.t)}
          <br />
          <b>{two(shares(hp.shares))}</b> sIMD
          {hover === points.length - 1 && <> · ≈ {whole(shares(hp.shares) * imdPerShare)} IMD</>}
          <br />
          block {hp.block.toLocaleString("en-US")}
        </div>
      )}
      <div className="cc-scan" aria-hidden="true" />
    </div>
  );
}
