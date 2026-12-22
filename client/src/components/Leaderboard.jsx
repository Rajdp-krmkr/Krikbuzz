import { TrophyIcon } from "./Icons.jsx";
import { LeaderboardSkeleton } from "./Skeletons.jsx";

export function Leaderboard({ leaderboard, loading, currentUserId }) {
  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title card-title-icon">
          <TrophyIcon size={15} />
          Leaderboard
        </h2>
        <span className="muted tabular">{leaderboard.length} fans</span>
      </div>

      {loading ? (
        <LeaderboardSkeleton />
      ) : leaderboard.length === 0 ? (
        <div className="empty-state">No predictions scored yet. Be the first on the board.</div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Fan</th>
                <th className="num">Exact</th>
                <th className="num">Pts</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {leaderboard.map((row, idx) => (
                <tr key={row.userId}>
                  <td>{idx + 1}</td>
                  <td>
                    <strong>{row.name}</strong>
                    {currentUserId && String(row.userId) === String(currentUserId) ? " (you)" : ""}
                  </td>
                  <td className="num">{row.exactHits ?? 0}</td>
                  <td className="num"><strong>{row.points}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
