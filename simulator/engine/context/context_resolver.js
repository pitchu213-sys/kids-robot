const topicChangingIntents = new Set(['REQUEST_ACTIVITY', 'ASK_QUESTION', 'GREETING', 'GOODBYE', 'POSTPONE', 'REFUSE']);

function result(resolutionStatus, resolvedIntent, resolvedTopic, evidence, fields = {}) {
  return {
    resolutionStatus, resolvedIntent, resolvedTopic, resolvedAnswer: null,
    selectedOptionId: null, relatedQuestionId: null, evidence: [evidence],
    ambiguityFlags: [], consumeQuestion: false, disposition: null, ...fields,
  };
}

export function changesTopic(signals, topic) {
  const { intent, targetSubject, topic: nextTopic } = signals;
  return topicChangingIntents.has(intent) && targetSubject !== 'OTHER'
    && nextTopic !== 'UNKNOWN' && nextTopic !== topic;
}

export function resolveContext(signals, question, adapter, originalText) {
  const { intent, topic, targetSubject, answerKind, isStop, normalizedText, negationDetected, ambiguity, needsClarification } = signals;
  if (isStop) return result('RESOLVED', 'STOP', 'UNKNOWN', 'explicit-stop', { consumeQuestion: true });

  const flags = ambiguity ? ['LANGUAGE_AMBIGUITY'] : [];
  if (intent === 'REQUEST_ACTIVITY'
      && (ambiguity || negationDetected || needsClarification || targetSubject === 'OTHER' || answerKind)) {
    return result('UNRESOLVED', 'UNKNOWN', 'UNKNOWN', 'activity-request-not-clear', {
      ambiguityFlags: [...flags, 'UNRESOLVED_ACTIVITY_REQUEST'],
    });
  }
  if (question && changesTopic(signals, question.topic)) {
    return result('NOT_APPLICABLE', intent, topic, 'topic-changed', { consumeQuestion: true, ambiguityFlags: flags });
  }

  if (!question) {
    if ((answerKind && (intent !== 'POSTPONE' || signals.needsContext)) || intent === 'ANSWER') {
      return result('UNRESOLVED', 'UNKNOWN', 'UNKNOWN', 'no-valid-question', {
        ambiguityFlags: [...flags, 'MISSING_QUESTION'],
      });
    }
    return result('NOT_APPLICABLE', intent, topic, 'standalone-intent', { ambiguityFlags: flags });
  }

  const related = { relatedQuestionId: question.questionId, ambiguityFlags: flags };
  if (question.type !== 'OPEN' && (targetSubject === 'OTHER' || intent === 'SHARE_INFORMATION')) {
    return result('NOT_APPLICABLE', intent, topic, 'independent-statement', { ambiguityFlags: flags });
  }

  const proposal = question.purpose === 'ACTIVITY_PROPOSAL';
  if (answerKind === 'POSTPONE' && targetSubject !== 'OTHER') {
    return result('RESOLVED', 'POSTPONE', question.topic, 'answer-postponed', {
      ...related, resolvedAnswer: answerKind, consumeQuestion: true, disposition: proposal ? 'deferred' : null,
    });
  }

  if (answerKind === 'UNKNOWN' || answerKind === 'UNCERTAIN') {
    return result('UNRESOLVED', 'ANSWER', question.topic, 'answer-not-decisive', { ...related, resolvedAnswer: answerKind });
  }
  if (ambiguity) {
    return result('UNRESOLVED', 'UNKNOWN', question.topic, 'ambiguous-language', related);
  }

  if (proposal && intent === 'REFUSE' && topic === question.topic && targetSubject === 'SELF') {
    return result('RESOLVED', 'REFUSE', question.topic, 'explicit-proposal-refusal', {
      ...related, resolvedAnswer: 'NEGATIVE', consumeQuestion: true, disposition: 'declined',
    });
  }

  if (question.type === 'YES_NO' && (answerKind === 'AFFIRMATIVE' || answerKind === 'NEGATIVE')) {
    const affirmed = answerKind === 'AFFIRMATIVE';
    if (needsClarification || (affirmed && negationDetected)) {
      return result('UNRESOLVED', 'UNKNOWN', question.topic, 'answer-needs-clarification', {
        ...related, ambiguityFlags: [affirmed && negationDetected ? 'CONFLICTING_POLARITY' : 'CLARIFICATION_REQUIRED'],
      });
    }
    return result('RESOLVED', proposal ? (affirmed ? 'ACCEPT_ACTIVITY' : 'REFUSE') : 'ANSWER', question.topic, 'yes-no-answer', {
      ...related, resolvedAnswer: answerKind, consumeQuestion: true, disposition: proposal && !affirmed ? 'declined' : null,
    });
  }

  if (question.type === 'CHOICE' && answerKind) {
    return result('UNRESOLVED', 'ANSWER', question.topic, 'choice-needs-option', {
      ...related, ambiguityFlags: ['OPTION_REQUIRED'],
    });
  }
  if (question.type === 'CHOICE' && !negationDetected && (intent === 'UNKNOWN' || intent === 'ANSWER')) {
    const matches = question.options.filter(({ aliases }) => aliases.some((alias) => adapter.matchesOption(normalizedText, alias)));
    if (matches.length > 1) {
      return result('UNRESOLVED', 'UNKNOWN', question.topic, 'multiple-option-matches', {
        ...related, ambiguityFlags: ['AMBIGUOUS_OPTION'],
      });
    }
    if (matches.length === 1) {
      return result('RESOLVED', 'ANSWER', question.topic, 'exact-option-match', {
        ...related, resolvedAnswer: originalText, selectedOptionId: matches[0].optionId, consumeQuestion: true,
      });
    }
  }

  if (question.type === 'OPEN' && normalizedText && (!needsClarification || intent === 'UNKNOWN')
      && (intent === 'ANSWER' || intent === 'UNKNOWN' || intent === 'SHARE_INFORMATION')) {
    return result('RESOLVED', 'ANSWER', question.topic, 'open-answer-preserved', {
      ...related, resolvedAnswer: originalText, consumeQuestion: true,
    });
  }

  if (intent !== 'UNKNOWN' && intent !== 'ANSWER') {
    return result('NOT_APPLICABLE', intent, topic, 'standalone-intent', { ambiguityFlags: flags });
  }
  return result('UNRESOLVED', 'UNKNOWN', question.topic, 'question-awaits-matching-answer', related);
}
