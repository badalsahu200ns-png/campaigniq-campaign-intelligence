import React, { useState } from "react";
import {
  BarChart3,
  Briefcase,
  Compass,
  DollarSign,
  FlaskConical,
  LayoutDashboard,
  Lock,
  Menu,
  Palette,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";
import type { NavSection } from "./types/api";
import { OverviewView } from "./pages/OverviewView";
import { ClientPortfolioView } from "./pages/ClientPortfolioView";
import { DecisionExplorerView } from "./pages/DecisionExplorerView";
import { PerformanceAnalysisView } from "./pages/PerformanceAnalysisView";
import { CreativeStudioView } from "./pages/CreativeStudioView";
import { ExperimentsView } from "./pages/ExperimentsView";
import { BudgetAllocationView } from "./pages/BudgetAllocationView";
import { EvidenceEvaluationView } from "./pages/EvidenceEvaluationView";
import { SettingsView } from "./pages/SettingsView";

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "portfolio", label: "Client Portfolio", icon: Briefcase },
  { id: "decisions", label: "Campaign Decisions", icon: Compass },
  { id: "performance", label: "Performance Analysis", icon: BarChart3 },
  { id: "creatives", label: "Creative Studio", icon: Palette },
  { id: "experiments", label: "Experiments", icon: FlaskConical },
  { id: "budget", label: "Budget Allocation", icon: DollarSign },
  { id: "evidence", label: "Results", icon: ShieldCheck },
  { id: "settings", label: "Settings", icon: Settings },
];

export function App() {
  const [activeNav, setActiveNav] = useState<NavSection>("overview");
  const [selectedCaseId, setSelectedCaseId] = useState<string>("case_36");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const openCaseInExplorer = (caseId: string) => {
    setSelectedCaseId(caseId);
    setActiveNav("decisions");
    setMobileMenuOpen(false);
  };

  const navigateTo = (section: NavSection) => {
    setActiveNav(section);
    setMobileMenuOpen(false);
  };

  const activeItem = NAV_ITEMS.find((n) => n.id === activeNav) || NAV_ITEMS[0];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? "open" : ""}`} aria-label="Primary Navigation">
        <div className="brand-header">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div className="brand-mark">
              <div className="brand-monogram" aria-hidden="true">C</div>
              <div>
                <div className="brand-name">CAMPAIGNIQ</div>
                <div className="brand-subtitle">Marketing Control Room</div>
              </div>
            </div>
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <nav style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          <ul className="nav-list">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isCurrent = activeNav === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className="nav-btn"
                    aria-current={isCurrent ? "page" : undefined}
                    onClick={() => navigateTo(item.id)}
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="sidebar-footer">
          <div style={{ fontWeight: 600, color: "var(--ink-primary)", marginBottom: 2 }}>
            Decision-Support Platform
          </div>
          <div>Creator: Badal Kumar Sahu</div>
          <a
            href="https://www.linkedin.com/in/badalsahu200ns"
            target="_blank"
            rel="noopener noreferrer"
          >
            LinkedIn Profile
          </a>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={17} />
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
              <span style={{ color: "var(--ink-muted)", fontWeight: 500 }}>Control Room</span>
              <span style={{ color: "var(--border-strong)" }}>/</span>
              <span style={{ fontWeight: 600, color: "var(--ink-primary)" }}>{activeItem.label}</span>
            </div>
          </div>
          <div className="topbar-meta">
            <span className="readonly-pill">
              <Lock size={12} /> Read-Only Ledger · output.csv Protected
            </span>
          </div>
        </header>

        <main className="content-area">
          {activeNav === "overview" && (
            <OverviewView
              onSelectCase={openCaseInExplorer}
              onNavigate={(tab) => navigateTo(tab)}
            />
          )}
          {activeNav === "portfolio" && (
            <ClientPortfolioView onSelectCase={openCaseInExplorer} />
          )}
          {activeNav === "decisions" && (
            <DecisionExplorerView
              initialCaseId={selectedCaseId}
              onCaseSelected={setSelectedCaseId}
            />
          )}
          {activeNav === "performance" && <PerformanceAnalysisView />}
          {activeNav === "creatives" && <CreativeStudioView />}
          {activeNav === "experiments" && (
            <ExperimentsView onSelectCase={openCaseInExplorer} />
          )}
          {activeNav === "budget" && (
            <BudgetAllocationView onSelectCase={openCaseInExplorer} />
          )}
          {activeNav === "evidence" && (
            <EvidenceEvaluationView onSelectCase={openCaseInExplorer} />
          )}
          {activeNav === "settings" && <SettingsView />}
        </main>

        <footer className="app-footer">
          <div>
            <strong>CAMPAIGNIQ</strong> — Enterprise Marketing Performance &amp; Budget Allocation Platform
          </div>
          <div>
            Created by <strong>Badal Kumar Sahu</strong> ·{" "}
            <a
              href="https://www.linkedin.com/in/badalsahu200ns"
              target="_blank"
              rel="noopener noreferrer"
            >
              https://www.linkedin.com/in/badalsahu200ns
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default App;
