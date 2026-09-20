import { Suspense } from "react";
import { LibraryPage } from "../../../components/library/LibraryPage";

export default function LibraryRoute() {
  return (
    <Suspense fallback={<main><h1>My designs</h1><p>Loading…</p></main>}>
      <LibraryPage />
    </Suspense>
  );
}
