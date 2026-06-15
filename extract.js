const fs = require('fs');
const log = fs.readFileSync('C:\\Users\\admin\\.gemini\\antigravity\\brain\\e2a64448-002d-43c9-b727-f738daae75d6\\.system_generated\\logs\\overview.txt', 'utf8');

// Find the first write_to_file call for manager-dashboard.component.css
const fileExt = "manager-dashboard.component.css";
let startIndex = log.indexOf(fileExt);
if (startIndex !== -1) {
  // It's going to be in the "CodeContent" field of the write_to_file call
  const codeContentMatch = log.match(/"CodeContent":"(.*?)","IsArtifact"/s);
  if (codeContentMatch) {
    // Unescape the string
    let css = codeContentMatch[1]
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
      
    // Write it back
    fs.writeFileSync('C:\\Users\\admin\\Documents\\GitHub\\Mosofty\\src\\app\\pages\\manager-dashboard\\manager-dashboard.component.css', css);
    console.log("Extracted CSS successfully.");
  } else {
    console.log("Could not find CodeContent");
  }
} else {
  console.log("Could not find css file in log");
}
