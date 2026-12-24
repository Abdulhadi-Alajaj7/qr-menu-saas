import {mkdtemp,writeFile,chmod,stat,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export function backupInput(env,output){
 const name=env.MONGODB_DB_NAME?.trim(),uri=env.MONGODB_URI?.trim();
 // Explicit database name prevents accidental dumps of the prior project or
 // an entire cluster. No URI/credential is ever printed or passed on argv.
 if(!name||!/^vefa_[A-Za-z0-9_-]{1,57}$/.test(name)||!uri||!/^mongodb(?:\+srv)?:\/\/[^\s]+$/.test(uri)||!output)throw Error('Set explicit MONGODB_DB_NAME (vefa_ prefix), MONGODB_URI and external backup directory');
 const db=/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/.exec(uri)?.[1];
 if(db&&decodeURIComponent(db)!==name)throw Error('URI database must match MONGODB_DB_NAME for backup');
 return {name,uri,output};
}
async function main(){
 let configDir,backupDir,completed=false;
 try{
  const {name,uri,output}=backupInput(process.env,process.argv[2]);
  const destination=await realpath(output),repo=fileURLToPath(new URL('../../',import.meta.url));
  if(destination===path.resolve(repo)||destination.startsWith(path.resolve(repo)+path.sep))throw Error('Backups must be outside the repository');
  if(!(await stat(destination)).isDirectory())throw Error('Backup destination must be an existing directory');
  if(spawnSync('mongodump',['--version'],{stdio:'ignore',windowsHide:true}).status!==0)throw Error('Install official MongoDB Database Tools (mongodump)');
  configDir=await mkdtemp(path.join(tmpdir(),'vefa-dump-config-'));
  await chmod(configDir,0o700);
  const configFile=path.join(configDir,'config.yml');await writeFile(configFile,'uri: '+JSON.stringify(uri)+'\n',{mode:0o600,flag:'wx'});
  backupDir=await mkdtemp(path.join(destination,name+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'));
  await chmod(backupDir,0o700);
  const archive=path.join(backupDir,'database.archive.gz');
  // No shell expansion or provider error logs; errors may contain secrets.
  const result=spawnSync('mongodump',['--config',configFile,'--db',name,'--archive='+archive,'--gzip','--quiet'],{stdio:'ignore',windowsHide:true,timeout:600000});
  if(result.status!==0)throw Error('Backup failed; verify database permissions, URI and network access');
  if(!(await stat(archive)).size)throw Error('Backup archive is empty');
  await chmod(archive,0o600);completed=true;
  console.log('Backup created: '+archive+' (store on encrypted private storage; test restoration separately)');
 }catch(e){console.error(e instanceof Error&&['Backup failed; verify database permissions, URI and network access','Backup archive is empty','Install official MongoDB Database Tools (mongodump)','Set explicit MONGODB_DB_NAME (vefa_ prefix), MONGODB_URI and external backup directory','URI database must match MONGODB_DB_NAME for backup','Backups must be outside the repository','Backup destination must be an existing directory'].includes(e.message)?e.message:'Backup failed; check destination and configuration');process.exitCode=1;}
 finally{
  if(configDir)await rm(configDir,{recursive:true,force:true});
  if(backupDir&&!completed)await rm(backupDir,{recursive:true,force:true});
 }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
