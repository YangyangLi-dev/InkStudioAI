"use client";

export function AppNav() {
  return (
    <nav aria-label="Primary" style={{ padding: "0.75rem 1.5rem", borderBottom: "1px solid #ddd" }}>
      <a href="/">InkStudio</a>
      {" · "}
      <a href="/generate">Generate</a>
      {" · "}
      <a href="/library">Library</a>
      {" · "}
      <a href="/upgrade">Upgrade</a>
      {" · "}
      <a href="/settings">Settings</a>
      {" · "}
      <a href="/dashboard">Dashboard</a>
    </nav>
  );
}
