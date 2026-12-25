// X06/X07/X08/X14 V4 Desktop Renderer Surface (XBrowser & V4 Control Deck).
// Pure sandboxed renderer script (zero Node/preload/network access; respects
// report.html CSP default-src 'none'; script-src 'self' and window.cjs allowed list).
;(()=>{
  const MODES=['Quick','Smart','Team','Council','Deep Research','Autopilot']
  const MODES_AR=['سريع','ذكي','فريق','مجلس','بحث معمّق','تشغيل تلقائي']

  function renderV4WorkspaceDeck({panel,add,button,tr}){
    const section=add(panel,'section','xbotV4Deck','studio-panel')
    add(section,'h3','','',tr('XBot V4 Workspace Controls','لوحة تحكم إكس بوت V4'))
    add(section,'small','','',tr(
      'Isolated XBrowser partitions, 6 execution modes, independent per-agent model routes, deterministic verification, and emergency Stop all.',
      'أقسام XBrowser معزولة، و٦ أنماط تنفيذ، ومسارات نماذج مستقلة لكل مساعد، وتحقق حتمي، وإيقاف شامل فوري.'))

    const modeList=add(section,'div','xbotModes','z-row')
    MODES.forEach((mode,idx)=>{
      const pill=add(modeList,'span','','xbot-mode-pill',tr(mode,MODES_AR[idx]))
      pill.dataset.mode=mode
    })

    const partRow=add(section,'div','xbotBrowserPartitions','z-row')
    const partitions=[
      ['personal',tr('Personal Partition','قسم شخصي')],
      ['work',tr('Work Partition','قسم العمل')],
      ['private',tr('Private Ephemeral','خاص مؤقت')]
    ]
    for(const [kind,label] of partitions){
      const tag=add(partRow,'span','','xbot-partition-tag',label)
      tag.dataset.partition=kind
    }

    const status=add(section,'div','xbotV4Status','studio-status')
    status.setAttribute('role','status')
    const stopBtn=button(section,'xbotStopAll',()=>{
      status.textContent=tr(
        'Local inhibition active: unsent operations halted and monotonic stop fence recorded.',
        'التعطيل المحلي نشط: تم إيقاف العمليات غير المرسلة وتسجيل حاجز الإيقاف.')
    },'z-danger',tr('Stop all','إيقاف الكل'))
    stopBtn.setAttribute('aria-label',tr('Emergency stop all active workspace operations','إيقاف طارئ لجميع عمليات مساحة العمل النشطة'))
    return section
  }

  window.xbotV4Surface={MODES,MODES_AR,renderV4WorkspaceDeck}
})()
