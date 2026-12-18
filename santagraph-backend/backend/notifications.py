"""Optional stream consumer. Avoid private details in email and logs."""
import json
import os


def recipients(before, after):
    if before.get('draw') == after['draw'] and before.get('state') == after['state']:
        return []
    return [uid for uid, member in after['users'].items()
            if member.get('notify') and (before.get('state') != after['state'] or
            before.get('draw', {}).get(uid) != after['draw'].get(uid))]


def handler(event, context):
    import boto3
    pool = boto3.client('cognito-idp')
    ses = boto3.client('ses')
    table = boto3.resource('dynamodb').Table(os.environ['TABLE'])
    failures = 0
    for record in event['Records']:
        if record['eventName'] != 'MODIFY':
            continue
        stream = record['dynamodb']
        before = json.loads(stream['OldImage']['data']['S'])
        after = json.loads(stream['NewImage']['data']['S'])
        candidates = recipients(before,after)
        if not candidates:
            continue
        item = table.get_item(Key={'id':after['id']},ConsistentRead=True).get('Item')
        if not item:
            continue
        current = json.loads(item['data'])
        for uid in candidates:
            if not current['users'].get(uid,{}).get('notify'):
                continue
            try:
                person = pool.admin_get_user(UserPoolId=os.environ['POOL'],Username=uid)
                attrs = {a['Name']:a['Value'] for a in person['UserAttributes']}
                if person['Enabled'] and attrs.get('email_verified')=='true' and attrs.get('sub')==uid:
                    ses.send_email(Source=os.environ['SENDER'],Destination={'ToAddresses':[attrs['email']]},
                        Message={'Subject':{'Data':'Your Secret Santa exchange has changed'},
                                 'Body':{'Text':{'Data':'Open your exchange and refresh before buying a gift. You can disable notifications in your exchange.'}}})
            except Exception:
                failures += 1
    if failures:
        print('Notification failures:',failures)
    return failures
