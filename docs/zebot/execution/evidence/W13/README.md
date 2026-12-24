# MCP client and gateway · synthetic gate

AW13 covers both local transports, discovery, lost sessions, bad frames, incompatible versions, cursor loss and revoked authority. Q13 and Q14 preserve one original request and hold uncertain effects. AV3-16 keeps UI content inert. Disable incoming access and quarantine changed descriptors across reconnect. PF06 reconciles five F06 units in strict.json and N02 in additional.json. C58 and C59 drive the staged SDK, C24 supplies the interface, C62 and C70 remain references. No missing source IDs. No live accounts counted.

Run the AV3-16 cases from W13.resources.test.mjs against a36a509a and the gate revision. Five prior failures became six passes including the positive control. The HTTP timing fixture simulated delayed exchanges over loopback. Local boot results are in desktop-01425/probe.json. Feed the named test from the gate revision on stdin from each checkout’s acceptance directory via node --test-name-pattern="AV3-16" --input-type=module - . See [red](red.txt) and [green](green.txt).

Independent reviewer bridge31review passed the bounded synthetic review. The [clean Windows suite](../../desktop-01445/gate.txt) at 6f3b17f3a16a5ea7479af217dd7fc80848b673d4 recorded 565 passes and zero skips. [CI](https://github.com/TheHalfmoon/ZeBot/actions/runs/51576577083) passed. Reproduce with the [Windows commands](../../desktop-01444/README.md) at this revision and retain the source locks and notices. See [pins](sources.json), [strict parity](strict.json) and [local observations](../../desktop-01445/README.md).

Qualify the installed gateway, full remote link with actual packet loss, physical consent and distribution. Measure catalog scale and alerts when composed. No public listener or automatic grants.
