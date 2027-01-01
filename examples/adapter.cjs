'use strict';
// A driver for an in-memory form. Replace only the driver and ledger in a trusted host.
const {fromText,check,Mapping,createCMSAdapter}=require('..');
const schema={format:'cms-form-3',module:'活动',site:'https://cms.example.org',
  route:'/events/new',page:'add',actions:['保存草稿'],
  fields:[{label:'项目名称',type:'text',required:true},{label:'活动日期',type:'date'}]};
const batch=fromText('目标模块,录入场景,操作,项目名称,活动日期\n活动,表单,新增,装帧体验课,2027-04-01');
const job=batch.jobs[0],binding=Mapping.bind(schema,batch);
check(job); // Only this fictional example is pre-approved.
const records=new Map(),log=new Map();
let form=[];
const adapter=createCMSAdapter({
  schema,
  ledger:{read:id=>log.get(id),write:(id,entry)=>log.set(id,entry)},
  driver:{
    snapshot:()=>({schema,blank:form.length===0}),
    fill(packet){form=packet.fields;},
    readBack(){return form;},
    saveDraft(packet,idempotencyKey){
      if(!records.has(idempotencyKey)){
        records.set(idempotencyKey,{site:packet.site,title:packet.title,status:'草稿',number:'LOCAL-001'});
      }
      return records.get(idempotencyKey);
    }
  }
});
async function demo(){
  const first=await adapter.run(job,binding,'draft');
  const again=await adapter.run(job,binding,'draft');
  if(first.action!=='saved'||again.action!=='skip'||records.size!==1)throw Error('Unexpected receipt');
  console.log(JSON.stringify({first,again,records:records.size}));
}
demo().catch(e=>{console.error(e);process.exitCode=1;});
