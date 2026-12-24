const {fork}=require('node:child_process')
const path=require('node:path')
const child=fork(path.join(__dirname,'fixture-gateway.mts'),[],{
 execArgv:['--import',require('node:url').pathToFileURL(require.resolve('tsx',{paths:[process.cwd()]})).href],
 env:{...process.env,NODE_ENV:'test'},stdio:['ignore','ignore','pipe','ipc']})
child.stderr.on('data',data=>{if(!String(data).includes('better-sqlite3'))process.stderr.write(data)})
child.on('message',m=>{process.stdout.write(JSON.stringify(m)+'\n')})
process.stdin.resume()
process.stdin.on('end',()=>{child.kill()})
child.on('exit',code=>process.exit(code||0))
setTimeout(()=>{child.kill()},180000).unref()
