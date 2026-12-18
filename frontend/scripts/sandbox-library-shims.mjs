// Browser-only process shim; injected as a lexical dependency of guest bundles.
// No OS environment or host process object is serialized into QuickJS.
import process from 'process/browser';
export {process};
