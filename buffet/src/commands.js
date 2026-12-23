// Single source for slash commands so the prompt can suggest them and /help can list them.
export const COMMANDS=[
 {name:'/build',args:'GOAL',desc:'Plan a goal across agents, open PRs, review and merge'},
 {name:'/repo',args:'OWNER/NAME',desc:'Set the GitHub repo Buffet works on'},
 {name:'/stop',args:'',desc:'Stop the running chat or build'},
 {name:'/new',args:'',desc:'Start a fresh conversation in the focused panel'},
 {name:'/resume',args:'',desc:'Retry PR reviews stopped in this session'},
 {name:'/undo',args:'PR',desc:'Revert a PR Buffet merged'},
 {name:'/post',args:'GOAL',desc:'Post signed tasks for other machines'},
 {name:'/claim',args:'ISSUE',desc:'Claim and build a signed task from a peer'},
 {name:'/key',args:'',desc:'Show this machine\u2019s public claim key'},
 {name:'/share',args:'give|add|list|revoke',desc:'Share team usage grants'},
 {name:'/split',args:'[ID]',desc:'Split the focused panel side by side'},
 {name:'/stack',args:'[ID]',desc:'Stack the focused panel vertically'},
 {name:'/pop',args:'[ID]',desc:'Float or dock a panel'},
 {name:'/save',args:'NAME',desc:'Save the current layout'},
 {name:'/layout',args:'NAME',desc:'Load a saved layout'},
 {name:'/help',args:'',desc:'List commands'},
 {name:'/quit',args:'',desc:'Exit Buffet'}]
export function suggest(line){
 if(!line.startsWith('/')||line.includes(' '))return []
 const typed=line.toLowerCase()
 return COMMANDS.filter(c=>c.name.startsWith(typed))
}
