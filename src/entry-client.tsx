import { hydrate } from '@solidjs/web';
import { enableRichArguments } from '@solidjs/web/server-functions/rich-args';
import App, { Document } from './app';
import guardServerCalls from './auth/stale-build';

// Before anything can call the server. Solid 2 sends server function
// arguments as plain JSON unless the seroval encoder is installed, and
// refuses a call whose arguments JSON cannot carry (a Date, Map, Set,
// typed array, undefined, File)
enableRichArguments();
guardServerCalls();

hydrate(
  () => (
    <Document>
      <App />
    </Document>
  ),
  document,
);
