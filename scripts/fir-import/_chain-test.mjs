let s = "No. Name (नाम) Alias (उपनाम) Relative's Name Present Address(@aaiet पता) (क्र.सं.) (रिश्तेदार का नाम) सुनील Father's Name: THAR . गांव सैया खेडा सोनीपत, GANNAUR,SONIPAT,HARYANA, INDIA";
const step = (label, re, flags = "g") => {
  s = s.replace(new RegExp(re, flags), "");
  console.log(label.padEnd(28), "→", JSON.stringify(s.slice(0, 70)));
};
step("1 Present...", "Present\\s*[^()\\n]{0,16}\\(?\\s*(?:वर्तमान|@daiel|@daiet|@aaiet|&0ता)?[^()\\n]{0,10}पता\\s*\\)?");
step("2 Present Address", "Present\\s+Address");
step("3 (क्र.सं.)", "\\(\\s*क्र\\.?\\s*स?ं?\\.?\\s*\\)");
step("4 (रिश्तेदार...)", "\\(\\s*रिश्तेदार का नाम\\s*\\)");
step("5 No...Name", "(?:S\\.?\\s*)?No\\.?\\s*Name");
step("6 Name (नाम)", "Name\\s*\\(\\s*नाम\\s*\\)");
step("7 Alias (उपनाम)", "Alias\\s*\\(\\s*उपनाम\\s*\\)");
step("8 Relative's Name", "Relative'?s\\s*Name");
step("10 collapse", "\\s+", " ");
console.log("final codes:", [...s.slice(0, 8)].map(c => c.codePointAt(0).toString(16)).join(" "));
