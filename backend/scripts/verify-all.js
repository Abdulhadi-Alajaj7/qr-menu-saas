// Safe-by-default integration runner. No production credentials or secret
// values are printed; only disposable records are created by the live tests.
import { verificationConfig, runPlan, stages } from './verification-plan.js';

try {
  const plan = verificationConfig(process.env, process.argv.slice(2));
  console.log('Verification database: ' + plan.database);
  console.log(plan.useConfigured
    ? 'Using configured DEVELOPMENT database; disposable test records will be created and cleaned.'
    : 'Using a separate verification database; application database data is not changed.');
  const completed = await runPlan(plan);
  console.log('\nBACKEND VERIFICATION PASSED (' + completed + '/' + stages.length + ' stages)');
} catch (err) {
  // getConfig and runPlan only expose controlled diagnostic messages. Do not
  // print raw subprocess errors / connection strings.
  console.error('BACKEND VERIFICATION FAILED: ' + (err instanceof Error ? err.message : 'Unexpected failure'));
  process.exitCode = 1;
}
