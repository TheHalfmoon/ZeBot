# ZeBot feature sourcing • 19 December 2026

This extends the existing roadmap. Phases indicate proposed integration order. Every linked file was fetched at the indicated Git revision and screened for relevant code or exports. Repository license labels from GitHub are preliminary metadata. Verify pinned file notices, dependencies, local modifications and portability before intake. Treat Review and NOASSERTION as unresolved metadata. The only new code port is the review-only normalizer from S01. The other paths are candidates. Preserve upstream notices and keep the existing device, provider and payment authorities.

## Priority and acceptance

### 1 · علّم زي مرة واحدة

أرِه كيف تستخرج تقريرًا أسبوعيًا. يحوّل الخطوات إلى مهارة فيها حقول متغيرة، ويطلب المساعدة عند تغيّر الصفحة.

تسجيل تجريبي ثم معاينة واعتماد نسخة في Bostan. اربط عناصر الصفحة بمعرّفات موثوقة من Orcel.

**التحقق** — عند تغيّر زر الإرسال يتوقف قبل النقر، ولا تُحفظ قيم الحقول.

[S01](https://github.com/OthmaneBlial/FreeComputerUse/blob/6cfb8f8fb2a904a38f5dccad3c9668535bf52355/src/teach/Recorder.ts) · [S18](https://github.com/TheHalfMoon/Bostan/blob/0b0d7173e653419cb79e87c6c4887b467b7fe587/ui/src/lib/skill-studio.ts) · [S31](https://github.com/microsoft/playwright/blob/28ec17cb547dfa2b5d7c1b37378b32639240d2a5/packages/playwright-core/src/server/recorder/recorderApp.ts) · [S30](https://github.com/OthmaneBlial/FreeComputerUse/blob/6cfb8f8fb2a904a38f5dccad3c9668535bf52355/src/actions/executor.ts)

### 1 · صندوق القرارات

في الصباح ترى ما أُنجز، وما يحتاج قرارًا، وما سيفوتك اليوم. افتح القرار من الهاتف وأكمل المهمة على اللابتوب.

اجمع تنبيهات البوتات في بطاقة واحدة لكل طلب، مع مهلة وسبب التوقف وأثر الاختيار.

**التحقق** — إذا وافقت من هاتفين في اللحظة نفسها تستأنف مهمة واحدة فقط.

[S02](https://github.com/openclaw/lobster/blob/ccf81e11fc111a03c541166c85b6d009576c45a3/src/resume.ts) · [S03](https://github.com/google/A2UI/blob/f00f81913052ff0e9eb597c6f0a4ef310601c9cd/typescript/renderers/lit/src/index.ts) · [S09](https://github.com/openclaw/openclaw/blob/1fa1777df0d8b1372545b56ba29b2211be4ac738/src/infra/event-session-routing.ts) · [S14](https://github.com/TheHalfMoon/Montral/blob/1eb55138ceb1a3b0d4ecc009169159387a538c10/apps/api/src/routes/incidents.ts)

### 1 · متابعة الوعود والمواعيد

التقط وعدًا مثل «أرسل لك العرض الخميس». جهّز المسودة وذكّرني إذا لم يصل الرد.

ابدأ بالبريد والتقويم المفوضين. اربط كل التزام بالمصدر والشخص والموعد والمنطقة الزمنية.

**التحقق** — وصول رد أو تغيير الموعد يلغي التذكير القديم. الرسالة تبقى مسودة.

[S26](https://github.com/elie222/inbox-zero/blob/059459bb2aded721f965cefbf3fa669540cc0a3b/apps/web/utils/follow-up/process.ts) · [S24](https://github.com/calcom/cal.com/blob/ae027bb70e694e2d2c44569f398d6cbcee0389b1/packages/features/busyTimes/services/getBusyTimes.ts) · [S19](https://github.com/activepieces/activepieces/blob/d37c0ab4f0e3c0eb1ccfe1fd2b0a8ad6229ef297/packages/server/engine/src/lib/operations/trigger-hook.operation.ts)

### 1 · جرّب قبل أن تنفّذ

شاهد ما سيتغير، وما يمكن التراجع عنه، وأي خطوة تحتاج إذنًا. بعد التنفيذ تظهر النتيجة مع الدليل.

أعد استخدام نقاط استعادة Zain وبيان أدلة Ascout. فرّق بين تعديل ملف وإرسال خارجي.

**التحقق** — استعد ملفًا بعد فشل الاختبار، وتحقّق من عدم إعادة إرسال رسالة مجهولة النتيجة.

[S15](https://github.com/TheHalfMoon/Ascout/blob/f9b539c6449277fa6c25021cd7a94ae5bf093b88/src/evidence/manifest.ts) · [S08](https://github.com/langchain-ai/langgraph/blob/a17c5dc0f228aeec0306ff935080b1a8479b1ea2/libs/langgraph/langgraph/pregel/_retry.py) · [S02](https://github.com/openclaw/lobster/blob/ccf81e11fc111a03c541166c85b6d009576c45a3/src/resume.ts)

### 1 · مراقبة التغييرات المهمة

راقب التذكرة أو الموعد الذي أريده. أخبرني فقط عند تحقق الشرط، مع السعر السابق والجديد.

اجمع تغيّر المخزون مع إشعارات Montral. افصل الرصد عن تفويض الشراء في ZeCard.

**التحقق** — تغيير الإعلان أو ترتيب الصفحة لا يطلق تنبيهًا. نفاد المخزون يعطّل العرض القديم.

[S06](https://github.com/dgtlmoon/changedetection.io/blob/2c15b77c977d2a5ea82737c719aea99d5a8ee4a4/changedetectionio/processors/restock_diff/difference.py) · [S14](https://github.com/TheHalfMoon/Montral/blob/1eb55138ceb1a3b0d4ecc009169159387a538c10/apps/api/src/routes/incidents.ts) · [S19](https://github.com/activepieces/activepieces/blob/d37c0ab4f0e3c0eb1ccfe1fd2b0a8ad6229ef297/packages/server/engine/src/lib/operations/trigger-hook.operation.ts)

### 2 · ذاكرة يمكن تصحيحها

اسأل «لماذا اخترت هذا المطار؟» وشاهد مصدر المعلومة وتاريخها. غيّر التفضيل الشخصي دون تغيير تفضيلات العمل.

سجّل زمن السريان والانتهاء لكل تفضيل. اجعل البحث في الشاشة اختياريًا ومحليًا مع إخفاء البيانات الحساسة.

**التحقق** — تفضيل يبدأ الشهر المقبل لا يغيّر حجز اليوم، وحذف التفضيل يزيله من نتائج البحث.

[S04](https://github.com/getzep/graphiti/blob/cdb6ff92721d4b575ea7e5c70465b3cb0791552f/graphiti_core/utils/maintenance/temporal_edge_utils.py) · [S05](https://github.com/screenpipe/screenpipe/blob/1f96601d03ed5a69710174627e581da816a5d574/crates/screenpipe-redact/src/lib.rs) · [S27](https://github.com/TheHalfMoon/Syag/blob/47d5d2aaaaeb7b3499f943b43ff82188ddcca7fe/syag/global_graph.py)

### 2 · ابدأ من أي تطبيق

ابدأ بالصوت، ثم أكمل من قناة أخرى دون نسخ المحادثة. انقل فقط ما يحتاجه البوت التالي.

اربط هويات القنوات بحساب واحد، مع تسليم محدود للسياق وإمكانية سحب الاقتران.

**التحقق** — لا يظهر سياق خاص في مجموعة عامة بعد تحويل المهمة أو إعادة الاتصال.

[S09](https://github.com/openclaw/openclaw/blob/1fa1777df0d8b1372545b56ba29b2211be4ac738/src/infra/event-session-routing.ts) · [S07](https://github.com/openai/openai-agents-python/blob/cca301d5176cc82e1146b240ebd6db56900006c1/src/agents/handoffs/history.py) · [S02](https://github.com/openclaw/lobster/blob/ccf81e11fc111a03c541166c85b6d009576c45a3/src/resume.ts)

### 2 · ميزانية لكل بوت

حدّد سقفًا شهريًا لمصاريف النماذج. اعرف تكلفة كل نتيجة وأوقف البوت الذي يستهلك الميزانية.

اربط محددات Zain بموازنات Paperclip وبملفات البوتات. افصل مصاريف النماذج عن رصيد البطاقة.

**التحقق** — عند استنفاد الميزانية يتوقف الاستدعاء قبل الشبكة، ولا يتحول إلى مزود آخر تلقائيًا.

[S29](https://github.com/paperclipai/paperclip/blob/b81fb509104b60fb11be17ff3aabd0fbf9c95772/server/src/services/budgets.ts) · [S21](https://github.com/bytedance/deer-flow/blob/bd027adfb422827d0f773d9afbe493874b8409dc/frontend/src/core/subagents/hooks.ts) · [S07](https://github.com/openai/openai-agents-python/blob/cca301d5176cc82e1146b240ebd6db56900006c1/src/agents/handoffs/history.py)

### 2 · محادثة صوتية قابلة للمقاطعة

قل «افتح التقرير على اللابتوب... أقصد جهاز المكتب». ينتظر اكتمال التصحيح ثم يوضح الجهاز المقصود.

قارن اكتشاف نهاية الدور في Pipecat مع توقيت الكلمات في Wispral. أوقف الإدخال محليًا قبل انتظار النموذج.

**التحقق** — في اختبار عربي وإنجليزي لا تنفَّذ الجملة الجزئية، ولا يستقبل الجهاز الأول أمرًا.

[S25](https://github.com/pipecat-ai/pipecat/blob/177ba24cdb8056d91558d48c444df2ed92c68111/src/pipecat/turns/user_turn_processor.py) · [S16](https://github.com/TheHalfMoon/Wispral/blob/3945fed6b713da23c0ec954b3a95234ff41dd8df/crates/wispral-speech/src/lib.rs)

### 2 · مهارات شخصية قابلة للتعديل

احفظ المهارة باسمك وجرّبها على بيانات وهمية. شاهد الفرق بين النسخ وأعد السابقة إذا تراجعت الجودة.

اجمع محرر Bostan وقوالب المتغيرات وفحص المهارات قبل التثبيت. اطلب إذنًا مستقلًا لأي صلاحية جديدة.

**التحقق** — رفض الصلاحية الجديدة يترك الإصدار القديم صالحًا للاستخدام.

[S18](https://github.com/TheHalfMoon/Bostan/blob/0b0d7173e653419cb79e87c6c4887b467b7fe587/ui/src/lib/skill-studio.ts) · [S10](https://github.com/NousResearch/hermes-agent/blob/2819be45678626c000b584c6755068c55085e5bd/tools/skill_manager_scan.py) · [S11](https://github.com/simonw/llm/blob/57caccaf48cd7cac0db6b8c20d38d2d24bb1e077/llm/templates.py)

### 2 · مكتب أبحاث متوازٍ

اطلب مقارنة عشرات الخيارات. يعرض كل صف المصدر وتاريخه وما ينقصه، وتستطيع تحديث صف واحد.

قسّم الأسئلة عبر Ecra، وشغّل عمالًا محدودي العدد، واترك تقييم الاستشهادات منفصلًا.

**التحقق** — فشل مصدرين لا يمحو النتائج السليمة، ولا تُملأ الخانات الناقصة بالتخمين.

[S28](../../master-plan-v1/sources.csv) · [S20](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/deep_researcher.py) · [S21](https://github.com/bytedance/deer-flow/blob/bd027adfb422827d0f773d9afbe493874b8409dc/frontend/src/core/subagents/hooks.ts) · [S15](https://github.com/TheHalfMoon/Ascout/blob/f9b539c6449277fa6c25021cd7a94ae5bf093b88/src/evidence/manifest.ts)

### 3 · ملفات تتحول إلى أعمال

حوّل فواتير وملفات Word إلى جدول قابل للتحقق. اضغط على القيمة للعودة إلى صفحتها الأصلية.

اجمع استخراج النص والجداول مع فحص بنية ملف PDF في Paperway. احتفظ بمرجع الصفحة والخلية.

**التحقق** — اختبر الجداول العربية والمبالغ والصفحات المصوّرة. علّم الخانات المشكوك فيها للمراجعة.

[S22](https://github.com/microsoft/markitdown/blob/3ad018d01cdd2227f8e0942c18b199df547503b5/packages/markitdown/src/markitdown/converters/_docx_converter.py) · [S23](https://github.com/docling-project/docling/blob/c45fb81d1e6d2ae927c90759a9bc6e6c31b37ce0/docling/models/stages/table_structure/table_structure_model.py) · [S17](../../master-plan-v1/sources.csv)

### 3 · مطابقة طلبات ZeCard

اربط كل حجز بالتفويض والإيصال والخصم والاسترداد، ونبّهني عند وجود خصم دون تذكرة.

استفد من نماذج AP2 وتجربة المطابقة في Actual. تأكيد الإصدار والدفع لدى الشريك المختص.

**التحقق** — إذا ظهر خصم بلا تأكيد حجز، ابدأ المطابقة وأوقف إعادة الشراء.

[S13](https://github.com/google-agentic-commerce/AP2/blob/e1ea56db72a6385bce3e5c1112b3a56ce60acb43/code/sdk/python/ap2/models/mandate.py) · [S12](https://github.com/actualbudget/actual/blob/9f48aa39b69ba1c28b1b2124dfa689f04613e4df/packages/desktop-client/src/components/accounts/Reconcile.tsx) · [S15](https://github.com/TheHalfMoon/Ascout/blob/f9b539c6449277fa6c25021cd7a94ae5bf093b88/src/evidence/manifest.ts)

### 3 · مساحة عمل تفاعلية لكل مهمة

بدل متابعة عشرات الرسائل، افتح جدول الرحلات أو شاشة الأجهزة أو قائمة مشتريات تتحدث مع المهمة.

قيّد العرض بعناصر معروفة من كتالوج محلي مع دعم اتجاه العربية. افحص كل إجراء عند تنفيذه.

**التحقق** — ارفض عنصرًا غير معروف أو إجراءً صادرًا من بطاقة قديمة، واحتفظ بنسخة نصية.

[S03](https://github.com/google/A2UI/blob/f00f81913052ff0e9eb597c6f0a4ef310601c9cd/typescript/renderers/lit/src/index.ts) · [S21](https://github.com/bytedance/deer-flow/blob/bd027adfb422827d0f773d9afbe493874b8409dc/frontend/src/core/subagents/hooks.ts)

### 3 · من بلاغ إلى إصلاح موثّق

عند تكرار مشكلة يربط زي البلاغ بالمشروع، ويعيد إنتاجها في Zain Build ثم يرفق نتيجة التحقق.

اربط Montral وعلاقات Syag وأدلة Ascout. استخدم تجارب محدودة لاختيار التصحيح بعد اختبار مستقل.

**التحقق** — لا يُغلق البلاغ إذا نجح البناء وفشل سيناريو المستخدم الأصلي.

[S14](https://github.com/TheHalfMoon/Montral/blob/1eb55138ceb1a3b0d4ecc009169159387a538c10/apps/api/src/routes/incidents.ts) · [S27](https://github.com/TheHalfMoon/Syag/blob/47d5d2aaaaeb7b3499f943b43ff82188ddcca7fe/syag/global_graph.py) · [S15](https://github.com/TheHalfMoon/Ascout/blob/f9b539c6449277fa6c25021cd7a94ae5bf093b88/src/evidence/manifest.ts) · [S32](https://github.com/karpathy/autoresearch/blob/228791fb499afffb54b46200aca536f79142f117/train.py)

### 3 · تشغيل المهام المعتادة بأقل تكلفة

أعد تشغيل الخطوات الثابتة دون استدعاء النموذج في كل مرة. استخدمه عند وجود فرق يحتاج فهمًا.

ثبّت نسخة المهارة وشروط التوقف واختبرها على أمثلة مستقلة. لا تعتمد إصلاحًا يوسّع الصلاحيات.

**التحقق** — قارن الوقت والاستدعاءات ونسبة النجاح على 30 حالة جديدة، وارفض أي تنفيذ خاطئ.

[S30](https://github.com/OthmaneBlial/FreeComputerUse/blob/6cfb8f8fb2a904a38f5dccad3c9668535bf52355/src/actions/executor.ts) · [S08](https://github.com/langchain-ai/langgraph/blob/a17c5dc0f228aeec0306ff935080b1a8479b1ea2/libs/langgraph/langgraph/pregel/_retry.py) · [S32](https://github.com/karpathy/autoresearch/blob/228791fb499afffb54b46200aca536f79142f117/train.py) · [S11](https://github.com/simonw/llm/blob/57caccaf48cd7cac0db6b8c20d38d2d24bb1e077/llm/templates.py)

## Candidate ledger

| ID | Repository | Pinned file | Repository license hint |
|---|---|---|---|
| S01 | OthmaneBlial/FreeComputerUse | [src/teach/Recorder.ts](https://github.com/OthmaneBlial/FreeComputerUse/blob/6cfb8f8fb2a904a38f5dccad3c9668535bf52355/src/teach/Recorder.ts) | MIT |
| S02 | openclaw/lobster | [src/resume.ts](https://github.com/openclaw/lobster/blob/ccf81e11fc111a03c541166c85b6d009576c45a3/src/resume.ts) | MIT |
| S03 | google/A2UI | [typescript/renderers/lit/src/index.ts](https://github.com/google/A2UI/blob/f00f81913052ff0e9eb597c6f0a4ef310601c9cd/typescript/renderers/lit/src/index.ts) | Apache-2.0 |
| S04 | getzep/graphiti | [graphiti_core/utils/maintenance/temporal_edge_utils.py](https://github.com/getzep/graphiti/blob/cdb6ff92721d4b575ea7e5c70465b3cb0791552f/graphiti_core/utils/maintenance/temporal_edge_utils.py) | Apache-2.0 |
| S05 | screenpipe/screenpipe | [crates/screenpipe-redact/src/lib.rs](https://github.com/screenpipe/screenpipe/blob/1f96601d03ed5a69710174627e581da816a5d574/crates/screenpipe-redact/src/lib.rs) | NOASSERTION |
| S06 | dgtlmoon/changedetection.io | [changedetectionio/processors/restock_diff/difference.py](https://github.com/dgtlmoon/changedetection.io/blob/2c15b77c977d2a5ea82737c719aea99d5a8ee4a4/changedetectionio/processors/restock_diff/difference.py) | Apache-2.0 |
| S07 | openai/openai-agents-python | [src/agents/handoffs/history.py](https://github.com/openai/openai-agents-python/blob/cca301d5176cc82e1146b240ebd6db56900006c1/src/agents/handoffs/history.py) | MIT |
| S08 | langchain-ai/langgraph | [libs/langgraph/langgraph/pregel/_retry.py](https://github.com/langchain-ai/langgraph/blob/a17c5dc0f228aeec0306ff935080b1a8479b1ea2/libs/langgraph/langgraph/pregel/_retry.py) | MIT |
| S09 | openclaw/openclaw | [src/infra/event-session-routing.ts](https://github.com/openclaw/openclaw/blob/1fa1777df0d8b1372545b56ba29b2211be4ac738/src/infra/event-session-routing.ts) | MIT |
| S10 | NousResearch/hermes-agent | [tools/skill_manager_scan.py](https://github.com/NousResearch/hermes-agent/blob/2819be45678626c000b584c6755068c55085e5bd/tools/skill_manager_scan.py) | NOASSERTION |
| S11 | simonw/llm | [llm/templates.py](https://github.com/simonw/llm/blob/57caccaf48cd7cac0db6b8c20d38d2d24bb1e077/llm/templates.py) | Apache-2.0 |
| S12 | actualbudget/actual | [packages/desktop-client/src/components/accounts/Reconcile.tsx](https://github.com/actualbudget/actual/blob/9f48aa39b69ba1c28b1b2124dfa689f04613e4df/packages/desktop-client/src/components/accounts/Reconcile.tsx) | MIT |
| S13 | google-agentic-commerce/AP2 | [code/sdk/python/ap2/models/mandate.py](https://github.com/google-agentic-commerce/AP2/blob/e1ea56db72a6385bce3e5c1112b3a56ce60acb43/code/sdk/python/ap2/models/mandate.py) | Apache-2.0 |
| S14 | TheHalfMoon/Montral | [apps/api/src/routes/incidents.ts](https://github.com/TheHalfMoon/Montral/blob/1eb55138ceb1a3b0d4ecc009169159387a538c10/apps/api/src/routes/incidents.ts) | MIT |
| S15 | TheHalfMoon/Ascout | [src/evidence/manifest.ts](https://github.com/TheHalfMoon/Ascout/blob/f9b539c6449277fa6c25021cd7a94ae5bf093b88/src/evidence/manifest.ts) | Apache-2.0 |
| S16 | TheHalfMoon/Wispral | [crates/wispral-speech/src/lib.rs](https://github.com/TheHalfMoon/Wispral/blob/3945fed6b713da23c0ec954b3a95234ff41dd8df/crates/wispral-speech/src/lib.rs) | Apache-2.0 |
| S17 | restricted source | [Withheld](../../master-plan-v1/sources.csv) | Review |
| S18 | TheHalfMoon/Bostan | [ui/src/lib/skill-studio.ts](https://github.com/TheHalfMoon/Bostan/blob/0b0d7173e653419cb79e87c6c4887b467b7fe587/ui/src/lib/skill-studio.ts) | MIT |
| S19 | activepieces/activepieces | [packages/server/engine/src/lib/operations/trigger-hook.operation.ts](https://github.com/activepieces/activepieces/blob/d37c0ab4f0e3c0eb1ccfe1fd2b0a8ad6229ef297/packages/server/engine/src/lib/operations/trigger-hook.operation.ts) | NOASSERTION |
| S20 | langchain-ai/open_deep_research | [src/open_deep_research/deep_researcher.py](https://github.com/langchain-ai/open_deep_research/blob/1b7d2e80db9faa586165c60e09096dbbfd483a64/src/open_deep_research/deep_researcher.py) | MIT |
| S21 | bytedance/deer-flow | [frontend/src/core/subagents/hooks.ts](https://github.com/bytedance/deer-flow/blob/bd027adfb422827d0f773d9afbe493874b8409dc/frontend/src/core/subagents/hooks.ts) | MIT |
| S22 | microsoft/markitdown | [packages/markitdown/src/markitdown/converters/_docx_converter.py](https://github.com/microsoft/markitdown/blob/3ad018d01cdd2227f8e0942c18b199df547503b5/packages/markitdown/src/markitdown/converters/_docx_converter.py) | MIT |
| S23 | docling-project/docling | [docling/models/stages/table_structure/table_structure_model.py](https://github.com/docling-project/docling/blob/c45fb81d1e6d2ae927c90759a9bc6e6c31b37ce0/docling/models/stages/table_structure/table_structure_model.py) | MIT |
| S24 | calcom/cal.com | [packages/features/busyTimes/services/getBusyTimes.ts](https://github.com/calcom/cal.com/blob/ae027bb70e694e2d2c44569f398d6cbcee0389b1/packages/features/busyTimes/services/getBusyTimes.ts) | MIT |
| S25 | pipecat-ai/pipecat | [src/pipecat/turns/user_turn_processor.py](https://github.com/pipecat-ai/pipecat/blob/177ba24cdb8056d91558d48c444df2ed92c68111/src/pipecat/turns/user_turn_processor.py) | BSD-2-Clause |
| S26 | elie222/inbox-zero | [apps/web/utils/follow-up/process.ts](https://github.com/elie222/inbox-zero/blob/059459bb2aded721f965cefbf3fa669540cc0a3b/apps/web/utils/follow-up/process.ts) | NOASSERTION |
| S27 | TheHalfMoon/Syag | [syag/global_graph.py](https://github.com/TheHalfMoon/Syag/blob/47d5d2aaaaeb7b3499f943b43ff82188ddcca7fe/syag/global_graph.py) | Apache-2.0 |
| S28 | restricted source | [Withheld](../../master-plan-v1/sources.csv) | Review |
| S29 | paperclipai/paperclip | [server/src/services/budgets.ts](https://github.com/paperclipai/paperclip/blob/b81fb509104b60fb11be17ff3aabd0fbf9c95772/server/src/services/budgets.ts) | MIT |
| S30 | OthmaneBlial/FreeComputerUse | [src/actions/executor.ts](https://github.com/OthmaneBlial/FreeComputerUse/blob/6cfb8f8fb2a904a38f5dccad3c9668535bf52355/src/actions/executor.ts) | MIT |
| S31 | microsoft/playwright | [packages/playwright-core/src/server/recorder/recorderApp.ts](https://github.com/microsoft/playwright/blob/28ec17cb547dfa2b5d7c1b37378b32639240d2a5/packages/playwright-core/src/server/recorder/recorderApp.ts) | Apache-2.0 |
| S32 | karpathy/autoresearch | [train.py](https://github.com/karpathy/autoresearch/blob/228791fb499afffb54b46200aca536f79142f117/train.py) | Review |

## First integrated trial

Teach a weekly read-only report on a local fixture site. Use semantic actions from an opted-in trusted recorder. Zain's browser video is separate evidence. Map opaque handles to a scoped catalog. Show the normalized draft with parameter descriptions, store a version through Bostan, then test against a disposable copy. Schedule with ScheduledTaskService. Stop on any missing, ambiguous or newly privileged target. Resume only after revalidation. Return a single decision card and receipts. No external send or payment in this trial.

Use matched accounts and 30 unseen cases per journey in Arabic, English and mixed text. Include changed page, user interruption, worker restart and lost receipt. Record verified outcomes, corrections, cost per completed task, p95 delay, duplicate effects, deleted-memory retrieval and wrong-target attempts. Compare the same tasks with manual completion and the selected competitors under the same permissions. No success claim until measured.
