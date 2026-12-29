import React from 'react';
import {createPortal} from 'react-dom';
import {Dialog} from '../../../components/ui/WorkbenchPrimitives.jsx';

// Same modal shell, focus restoration and buttons as existing Workbench dialogs.
export function HistoryDraftDialog({entry,onClose,onConfirm}) {
  return createPortal(<Dialog title="Open as new request" subtitle="Create an editable Local request from this history entry." onClose={onClose}>
    <p className="pp-muted-small" style={{overflowWrap:'anywhere'}}>{entry.method} · {entry.url}</p>
    <p className="pp-muted-small">Credentials and scripts are not restored. Review redacted fields before sending. The new draft may be recovered locally.</p>
    <div className="pp-action-dialog-buttons">
      <button type="button" autoFocus onClick={onClose}>Cancel</button>
      <button type="button" className="pp-modal-submit" onClick={onConfirm}>Open request</button>
    </div>
  </Dialog>,document.body);
}
