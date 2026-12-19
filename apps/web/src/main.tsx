import { StrictMode, Suspense, lazy, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Outlet } from "react-router-dom";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./styles.css";
import { brand } from "@pkg/shared/src/brand";
import { applyTheme } from "./lib/settings";
import { WalletProvider } from "./lib/wallet";
import { ToastProvider, LoadingRows } from "./components/ui";
import { Shell } from "./components/Shell";
import { Intro } from "./components/Intro";
import { PaletteProvider } from "./components/CommandPalette";
import Home from "./pages/Home";
import Landing from "./pages/Landing";
import NotFound from "./pages/NotFound";

const SafeList = lazy(() => import("./pages/SafeList"));
const SafeNew = lazy(() => import("./pages/SafeNew"));
const SafeDetail = lazy(() => import("./pages/SafeDetail"));
const SafeEmergency = lazy(() => import("./pages/SafeEmergency"));
const SafeRecovery = lazy(() => import("./pages/SafeRecovery"));
const Simulator = lazy(() => import("./pages/Simulator"));
const Cash = lazy(() => import("./pages/Cash"));
const CashDeposit = lazy(() => import("./pages/CashDeposit"));
const CashSend = lazy(() => import("./pages/CashSend"));
const CashReceive = lazy(() => import("./pages/CashReceive"));
const CashNotes = lazy(() => import("./pages/CashNotes"));
const Proof = lazy(() => import("./pages/Proof"));
const Docs = lazy(() => import("./pages/Docs"));
const Settings = lazy(() => import("./pages/Settings"));
const Operator = lazy(() => import("./pages/Operator"));
const HowItWorks = lazy(() => import("./pages/HowItWorks"));
const PayLink = lazy(() => import("./pages/PayLink"));
const SafeCancel = lazy(() => import("./pages/SafeCancel"));
const Market = lazy(() => import("./pages/Market"));
const MarketAgent = lazy(() => import("./pages/MarketAgent"));
const MarketPublish = lazy(() => import("./pages/MarketPublish"));
const MarketMine = lazy(() => import("./pages/MarketMine"));

applyTheme();
matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => applyTheme());

function App() {
  const [intro, setIntro] = useState(() => brand.intro.enabled && localStorage.getItem(brand.intro.rememberKey) !== "1" && location.pathname === "/");
  return (
    <WalletProvider>
      <ToastProvider>
        {intro && <Intro onDone={() => setIntro(false)} />}
        <BrowserRouter><PaletteProvider>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/how-it-works" element={<Suspense fallback={null}><HowItWorks /></Suspense>} />
            <Route element={<Shell><Suspense fallback={<LoadingRows n={4} />}><Outlet /></Suspense></Shell>}>
                <Route path="/app" element={<Home />} />
                <Route path="/safe" element={<SafeList />} />
                <Route path="/safe/new" element={<SafeNew />} />
                <Route path="/safe/:vault" element={<SafeDetail />} />
                <Route path="/safe/:vault/emergency" element={<SafeEmergency />} />
                <Route path="/safe/:vault/recovery" element={<SafeRecovery />} />
                <Route path="/safe/:vault/cancel" element={<SafeCancel />} />
                <Route path="/pay/:id" element={<PayLink />} />
                <Route path="/offline-recovery" element={<SafeEmergency offline />} />
                <Route path="/simulator" element={<Simulator />} />
                <Route path="/cash" element={<Cash />} />
                <Route path="/cash/deposit" element={<CashDeposit />} />
                <Route path="/cash/send" element={<CashSend />} />
                <Route path="/cash/receive" element={<CashReceive />} />
                <Route path="/cash/notes" element={<CashNotes />} />
                <Route path="/market" element={<Market />} />
                <Route path="/market/publish" element={<MarketPublish />} />
                <Route path="/market/edit/:id" element={<MarketPublish />} />
                <Route path="/market/me" element={<MarketMine />} />
                <Route path="/market/:id" element={<MarketAgent />} />
                <Route path="/proof" element={<Proof />} />
                <Route path="/docs" element={<Docs />} />
                <Route path="/docs/:page" element={<Docs />} />
                <Route path="/settings" element={<Settings onReplayIntro={() => setIntro(true)} />} />
                <Route path="/operator" element={<Operator />} />
                <Route path="*" element={<NotFound />} />
              </Route>
          </Routes>
        </PaletteProvider></BrowserRouter>
      </ToastProvider>
    </WalletProvider>
  );
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
