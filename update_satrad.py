import re

with open("server.ts", "r") as f:
    content = f.read()

# 1. Add replacement map
map_code = """    j = j.replace("KOOPSUD", "KOOPUD");

    const satradMap: Record<string, string> = {
      "SATRAD 233": "SATRAD 101",
      "SATRAD 231": "SATRAD 102",
      "SATRAD 234": "SATRAD 103",
      "SATRAD 232": "SATRAD 104",
      "SATRAD 213": "SATRAD 106",
      "SATRAD 212": "SATRAD 201",
      "SATRAD 225": "SATRAD 204",
      "SATRAD 223": "SATRAD 205",
      "SATRAD 224": "SATRAD 207",
      "SATRAD 242": "SATRAD 301",
      "SATRAD 243": "SATRAD 302",
      "SATRAD 244": "SATRAD 303",
      "SATRAD 245": "SATRAD 308",
      "SATRAD 226": "SATRAD 309",
      "SATRAD 211": "SATRAD 401",
      "SATRAD 216": "SATRAD 402",
      "SATRAD 214": "SATRAD 403",
      "SATRAD 215": "SATRAD 404",
      "SATRAD 222": "SATRAD 405",
      "SATRAD 221": "SATRAD 406",
      "SATRUDAL 111": "SATRUDAL 421"
    };

    for (const [oldName, newName] of Object.entries(satradMap)) {
      if (j.includes(oldName)) {
        j = j.replace(oldName, newName);
      }
    }"""

content = content.replace('    j = j.replace("KOOPSUD", "KOOPUD");', map_code)

# 2. Update Satrad logic
old_logic = """    } else if (mSatrad || mSatrudal) {
        kotama = "Koopudnas";
        kotas = "Kosek";
        satuan = toTitleCase((mSatrad || mSatrudal)![0]);
    }"""

new_logic = """    } else if (mSatrad || mSatrudal) {
        kotama = "Koopudnas";
        let satName = (mSatrad || mSatrudal)![0];
        let kosek = "Kosek";
        let matchNum = satName.match(/\d+/);
        if (matchNum) {
            let numStr = matchNum[0];
            if (numStr.startsWith("1")) kosek = "Kosek I";
            else if (numStr.startsWith("2")) kosek = "Kosek II";
            else if (numStr.startsWith("3")) kosek = "Kosek III";
            else if (numStr.startsWith("4")) kosek = "Kosek IV";
        }
        kotas = kosek;
        satuan = toTitleCase(satName);
    }"""

content = content.replace(old_logic, new_logic)

with open("server.ts", "w") as f:
    f.write(content)

