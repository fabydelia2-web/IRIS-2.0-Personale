// Run from the 0.16.79 FreeLLMAPI source checkout with tsx. Never load a user's database.
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import {pathToFileURL} from 'node:url'
const load=async file=>import(pathToFileURL(resolve('server/src',file+'.ts')).href)
process.env.NODE_ENV='test'
process.env.HOST='127.0.0.1'
process.env.ENCRYPTION_KEY=randomBytes(32).toString('hex')
process.env.FREEAPI_DB_PATH=':memory:'
const {initDb,getUnifiedApiKey}=await load('db/index')
const {createApp}=await load('app')
const {applyDeclarativeConfigFromEnv}=await load('services/declarative-config')
initDb(':memory:')
applyDeclarativeConfigFromEnv()
const app=createApp()
const server=app.listen(0,'127.0.0.1',()=>{
 if(!process.send) throw Error('Avvia tramite il processo di prova.')
 process.send({port:server.address().port,key:getUnifiedApiKey()})
})
process.on('disconnect',()=>server.close(()=>process.exit(0)))
