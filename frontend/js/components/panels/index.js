// Panel registry: maps a panel's `kind` (set in backend/services/workspace.py)
// to the component that renders its body. To add a panel type, add a component
// here and give a panel that kind on the server.

import { AgoraPanel } from './AgoraPanel.js';
import { AlembicPanel } from './AlembicPanel.js';
import { ArenaPanel } from './ArenaPanel.js';
import { AssayerPanel } from './AssayerPanel.js';
import { CalendarPanel } from './CalendarPanel.js';
import { ClassifierPanel } from './ClassifierPanel.js';
import { CodexPanel } from './CodexPanel.js';
import { CohortPanel } from './CohortPanel.js';
import { ComplexPanel } from './ComplexPanel.js';
import { DepositPanel } from './DepositPanel.js';
import { DungeonPanel } from './DungeonPanel.js';
import { InventoryPanel } from './InventoryPanel.js';
import { LedgerPanel } from './LedgerPanel.js';
import { MapPanel } from './MapPanel.js';
import { MasteryPanel } from './MasteryPanel.js';
import { NecropolisPanel } from './NecropolisPanel.js';
import { NodeCard } from './NodeCard.js';
import { PantheonPanel } from './PantheonPanel.js';
import { QuestsPanel } from './QuestsPanel.js';
import { ScripterPanel } from './ScripterPanel.js';
import { SignalChainPanel } from './SignalChainPanel.js';
import { TreasuryPanel } from './TreasuryPanel.js';

/** @type {Record<PanelKind, (props: { panelId: PanelId }) => any>} */
export const PANEL_COMPONENTS = {
    node: NodeCard,
    calendar: CalendarPanel,
    map: MapPanel,
    classifier: ClassifierPanel,
    alembic: AlembicPanel,
    scripter: ScripterPanel,
    codex: CodexPanel,
    complex: ComplexPanel,
    arena: ArenaPanel,
    cohort: CohortPanel,
    quests: QuestsPanel,
    twin: SignalChainPanel,
    ledger: LedgerPanel,
    necropolis: NecropolisPanel,
    treasury: TreasuryPanel,
    inventory: InventoryPanel,
    agora: AgoraPanel,
    pantheon: PantheonPanel,
    assayer: AssayerPanel,
    deposit: DepositPanel,
    mastery: MasteryPanel,
    dungeon: DungeonPanel,
};
