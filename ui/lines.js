'use strict';

// Один запрос на страницу истории для всех авторов или на отдельный SHA из MR.
async function loadLines(reports,{from,to,start=from},signal,progress){
  const batches=new Map();
  for(const report of reports){
    for(const [index,job] of report.lineJobs.entries()){
      if(!job)continue; // Уже обработано до переключения режима.
      const [project,page,sha,day,user,pageFrom=from,pageTo=to]=job;
      if(day<start)continue;
      const query=new URLSearchParams({from:pageFrom,to:pageTo,project,...(page?{page}:{sha})}).toString();
      if(!batches.has(query))batches.set(query,[]);
      batches.get(query).push({report,index,sha,counts:(user===null?report.lines:report.lines[user])[day]});
    }
  }
  const queue=batches.entries();
  let done=0;
  async function worker(){
    while(!signal.aborted){
      const next=queue.next();
      if(next.done)return;
      const [query,entries]=next.value;
      let stats;
      try{
        if(window.__TAURI__)stats=await window.__TAURI__.core.invoke('lines',{query});
        else{
          const reply=await gitLabFetch('/api/lines?'+query,{signal});
          if(reply.ok)stats=await reply.json();
        }
      }catch{
        // При ошибке остаётся исходная отметка «без статистики».
      }
      if(signal.aborted)return;
      for(const {report,index,sha,counts} of entries){
        const values=stats?.[sha];
        if(values){
          counts[0]+=values[0];
          counts[1]+=values[1];
          counts[2]--;
        }
        report.lineJobs[index]=null;
      }
      progress(++done,batches.size);
    }
  }
  progress(0,batches.size);
  await Promise.all(Array.from({length:Math.min(4,batches.size)},worker));
  if(!signal.aborted)for(const report of reports)report.lineJobs=[];
}
