import type { ConstituentBlock } from "@/lib/api";
import { formatAmount, formatPercent } from "@/lib/markets";

// Tiles shade by each member's move — green/red alpha, clamped at ±3%.
const tileColor = (change: number | null) => {
  if (change == null) return "transparent";
  const a = 0.18 + Math.min(Math.abs(change) / 3, 1) * 0.62;
  return change >= 0 ? `rgba(15, 122, 77, ${a.toFixed(2)})` : `rgba(217, 56, 30, ${a.toFixed(2)})`;
};

export default function ConstituentsPanel({ data, name }: { data: ConstituentBlock; name: string }) {
  const priced = data.quotes.filter((q) => q.price != null);
  const advancers = priced.filter((q) => (q.change ?? 0) > 0).length;
  const decliners = priced.filter((q) => (q.change ?? 0) < 0).length;
  const unchanged = priced.length - advancers - decliners;
  const movers = priced.filter((q) => q.change != null).sort((a, b) => b.change! - a.change!);
  const gainers = movers.slice(0, 5);
  const losers = [...movers].reverse().slice(0, 5);

  return (
    <div className="const-panel">
      <section aria-label="Market breadth">
        <h3 className="rule-heading">Market breadth</h3>
        <div className="breadth-bar" role="img" aria-label={`${advancers} advancing, ${decliners} declining`}>
          <i className="adv" style={{ width: priced.length ? `${(advancers / priced.length) * 100}%` : 0 }} />
          <i className="flat" style={{ width: priced.length ? `${(unchanged / priced.length) * 100}%` : 0 }} />
          <i className="dec" style={{ width: priced.length ? `${(decliners / priced.length) * 100}%` : 0 }} />
        </div>
        <p className="breadth-counts">
          <span className="up">{advancers} advancing</span>
          <span className="down">{decliners} declining</span>
          <span>{unchanged} unchanged</span>
          {data.missing > 0 && <span className="ink-mute">{data.missing} quotes unavailable</span>}
        </p>
      </section>

      <div className="movers-grid">
        <section>
          <h3 className="rule-heading">Top gainers</h3>
          <ul className="mover-list">
            {gainers.map((q) => (
              <li key={q.symbol}>
                <span>{q.name}</span>
                <span className="up">{formatPercent(q.change)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="rule-heading">Top losers</h3>
          <ul className="mover-list">
            {losers.map((q) => (
              <li key={q.symbol}>
                <span>{q.name}</span>
                <span className="down">{formatPercent(q.change)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {data.sectors.length > 0 && (
        <section>
          <h3 className="rule-heading">Sector performance</h3>
          <ul className="sector-list">
            {data.sectors.map((s) => (
              <li key={s.sector}>
                <span>{s.sector}</span>
                <span className={s.change >= 0 ? "up" : "down"}>{formatPercent(s.change)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {movers.length > 0 && (
        <section>
          <h3 className="rule-heading">Heatmap</h3>
          <div className="heat-grid">
            {movers.map((q) => (
              <div
                key={q.symbol}
                className="heat-tile"
                style={{ background: tileColor(q.change) }}
                title={`${q.name}: ${formatPercent(q.change)}`}
              >
                <strong>{q.symbol.replace(/\.(NS|BO)$/, "")}</strong>
                <span>{formatPercent(q.change)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="rule-heading">Constituents</h3>
        <div className="table-wrap">
          <table className="const-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Sector</th>
                <th className="num">Price</th>
                <th className="num">Change</th>
              </tr>
            </thead>
            <tbody>
              {[...data.quotes]
                .sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity))
                .map((q) => (
                  <tr key={q.symbol}>
                    <td>{q.name}</td>
                    <td className="ink-mute">{q.sector}</td>
                    <td className="num">{formatAmount(q.price)}</td>
                    <td className={`num ${q.change != null ? (q.change >= 0 ? "up" : "down") : ""}`}>
                      {formatPercent(q.change)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className="side-note">
          {name} membership is maintained by hand and may lag index reviews; the provider does not
          publish index weights, so none are shown.
          {data.stale ? " Some quotes are delayed." : ""}
        </p>
      </section>
    </div>
  );
}
