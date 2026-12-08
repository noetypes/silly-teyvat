import {autoAction,chooseCard,declareEnd,endPhase,enemyTurn,finishRound,flee,preparedDue,playCard,startRound,switchTo,takeAction,unitById,usePrepared,useSkill} from './battle-engine.js';
import {ITEMS} from './battle-items.js';

function playRound(round,choose){
    for(let turns=0;!round.over&&round.phase==='action';turns++){
        if(turns>=200)throw new Error('The battle fixture did not finish the round.');
        let action;
        if(round.pendingChoice)action=chooseCard(round,round.pendingChoice.cards[0]);
        else if(round.needsActive)action=switchTo(round,autoAction(round).id);
        else if(round.turn==='enemy')action=enemyTurn(round);
        else if(preparedDue(round))action=usePrepared(round);
        else action=choose(round);
        if(!action.ok)throw new Error(action.reason);
    }
    if(!round.over&&round.phase==='end')endPhase(round);
    return finishRound(round);
}

export function autoRound(round,{choose=autoAction}={}){
    return playRound(round,current=>takeAction(current,choose(current)));
}

// Script the party through the same paid actions available on the battle board.
export function playScriptedRound(state,steps=[],{cards=[],runAway=false,enemyFirst=false,diceCount=8,...options}={}){
    const queue=[...steps],hand=cards.map(card=>card.id),dice=Array.from({length:diceCount},()=>({face:'Omni'}));
    const round=startRound(state,{...options,first:enemyFirst?'enemy':'party',dice,hand,items:ITEMS});
    let nextCard=0;
    return playRound(round,current=>{
        if(nextCard<cards.length)return playCard(current,0,{target:cards[nextCard++].target});
        if(runAway){runAway=false;return flee(current);}
        while(queue.length&&unitById(current.state,queue[0].actor)?.hp<=0)queue.shift();
        const step=queue[0];
        if(!step)return declareEnd(current,'party');
        if(current.state.active.party!==step.actor)return switchTo(current,step.actor);
        queue.shift();
        return useSkill(current,step.move,{target:step.target});
    });
}
