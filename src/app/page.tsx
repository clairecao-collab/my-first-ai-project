import { LedgerApp } from "../components/LedgerApp";

export default function Home() {
  return (
    <main className="page">
      <header className="masthead">
        <span className="seal" aria-hidden="true">
          账
        </span>
        <div>
          <h1>个人记账</h1>
          <p>记下每一笔收支，心里有数。</p>
        </div>
      </header>
      <LedgerApp />
    </main>
  );
}
