// Append AFTER the original private loader/QA9 import. Never replace it.
import{register}from'node:module';
register('./payment-scope-wallet-hook.mjs',import.meta.url);
