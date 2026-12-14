const row = "(नाम) सुनील Father's Name: THAR";
console.log("input codes:", [...row.slice(0, 6)].map(c => c.codePointAt(0).toString(16)).join(" "));
console.log("match:", JSON.stringify(row.match(/^\(?नाम\)?\s*/)));
console.log("replaced:", JSON.stringify(row.replace(/^\(?नाम\)?\s*/, "")));
const reSource = /^\(?नाम\)?\s*/.source;
console.log("regex source codes:", [...reSource].map(c => c.codePointAt(0).toString(16)).join(" "));
