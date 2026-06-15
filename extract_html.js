const fs = require('fs');
const log = fs.readFileSync('C:\\Users\\admin\\.gemini\\antigravity\\brain\\e2a64448-002d-43c9-b727-f738daae75d6\\.system_generated\\logs\\overview.txt', 'utf8');

const fileExt = "manager-dashboard.component.html";
let startIndex = log.indexOf(fileExt);
let html = "";

// Find all matches of write_to_file for html
const regex = /"TargetFile":".*?manager-dashboard\.component\.html".*?"CodeContent":"(.*?)"/gs;
let match;
while ((match = regex.exec(log)) !== null) {
  html = match[1];
  // We'll keep the first one found that has a decent length, or maybe the last one before the "horizontal" change
}

// If we didn't find it with write_to_file, maybe replace_file_content?
if (!html) {
  console.log("No write_to_file found for HTML.");
} else {
  html = html.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  fs.writeFileSync('C:\\Users\\admin\\Documents\\GitHub\\Mosofty\\src\\app\\pages\\manager-dashboard\\manager-dashboard.component.html', html);
  console.log("Extracted HTML successfully.");
}
