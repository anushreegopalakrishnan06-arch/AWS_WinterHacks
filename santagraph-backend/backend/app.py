import hashlib
import json
import os
import re
import secrets
import time
from matching import solve, repair

LIMIT = 100


class Problem(Exception):
    def __init__(self, message, status=400):
        self.status = status
        super().__init__(message)


def check(condition, message="Invalid request", status=400):
    if not condition:
        raise Problem(message, status)


def field(body, key, size, required=True):
    value = body.get(key, "")
    check(isinstance(value, str) and len(value.encode()) <= size and
          all(ord(c)>=32 or c in "\n\t\r" for c in value) and
          (not required or value.strip()), "Check " + key)
    return value.strip()


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def member(name):
    return dict(name=name, key=secrets.token_hex(8), wish="", seen="")


def view(e, uid, reveal=False):
    users = e["users"]
    me = users[uid]
    target = e["draw"].get(uid)
    data = dict(id=e["id"], title=e["title"], budget=e["budget"], revision=e["revision"],
                host=e["host"] == uid, me=me["key"], wish=me["wish"], state=e["state"],
                members=[dict(name=m["name"], key=m["key"]) for m in users.values()],
                purchased=bool(me.get("locked")), notify=bool(me.get("notify")),
                emailAvailable=bool(os.environ.get("EMAIL_ENABLED") == "true"),
                changed=bool(target and me["seen"] and me["seen"] != target))
    if data["host"]:
        data["rules"] = e["rules"]
    if reveal and target:
        data["recipient"] = dict(name=users[target]["name"], wish=users[target]["wish"])
    return data


def run(store, uid, body):
    check(isinstance(body, dict))
    op = field(body, "op", 20)
    if op == "create":
        budget = body.get("budget")
        check(type(budget) is int and 1 <= budget <= 1000000, "Invalid budget")
        token = secrets.token_urlsafe(24)
        e = dict(id=secrets.token_hex(12), title=field(body,"title",100), budget=budget,
                 users={uid:member(field(body,"name",60))}, host=uid, revision=1,
                 invite=digest(token), expiry=int(time.time())+604800,
                 state="OPEN", rules=[], draw={})
        store.save(e, 0)
        return dict(view(e,uid), token=token)
    eid = field(body, "id", 24)
    check(re.fullmatch("[0-9a-f]{24}", eid))
    e = store.load(eid)
    check(e, "Exchange unavailable", 404)
    users = e["users"]
    rev = e["revision"]
    token = None
    if op == "join":
        check(e["state"] == "OPEN" and time.time() < e["expiry"] and
              secrets.compare_digest(digest(field(body,"token",64)), e["invite"]),
              "Invite invalid, expired or closed", 403)
        if uid in users:
            return view(e, uid)
        name = field(body,"name",60)
        check(len(users) < LIMIT, "Exchange full")
        check(all(m["name"].casefold()!=name.casefold() for m in users.values()), "Choose a unique name")
        users[uid] = member(name)
    else:
        check(uid in users, "Exchange unavailable", 403)
        if op == "get":
            return view(e, uid)
        check(type(body.get("revision")) is int and body["revision"] == rev,
              "Exchange changed. Refresh and retry.", 409)
        if op in ("draw","rules","invite"):
            check(uid == e["host"], "Organizer only", 403)
        keys = {m["key"]:u for u,m in users.items()}
        if op == "notify":
            check(os.environ.get("EMAIL_ENABLED") == "true", "Email disabled")
            check(type(body.get("enabled")) is bool)
            users[uid]["notify"] = body["enabled"]
        elif op == "purchase":
            check(type(body.get("purchased")) is bool)
            if body["purchased"]:
                check(e["state"]=="DRAWN" and users[uid]["seen"]==e["draw"][uid],
                      "Reveal your current recipient first")
                users[uid]["locked"] = e["draw"][uid]
            else:
                users[uid].pop("locked",None)
        elif op == "invite":
            check(e["state"] == "OPEN")
            token = secrets.token_urlsafe(24)
            e.update(invite=digest(token), expiry=int(time.time())+604800)
        elif op == "wish":
            users[uid]["wish"] = field(body,"wish",600,False)
        elif op == "rules":
            check(e["state"] != "DRAWN")
            rules = body.get("rules")
            check(isinstance(rules,list) and len(rules)<=300)
            for pair in rules:
                check(isinstance(pair,list) and len(pair)==2 and pair[0]!=pair[1] and
                      all(isinstance(x,str) and x in keys for x in pair))
            e["rules"] = rules
        elif op == "reveal":
            check(e["state"] == "DRAWN", "No active draw")
            if users[uid]["seen"] == e["draw"][uid]:
                return view(e,uid,True)
            users[uid]["seen"] = e["draw"][uid]
        elif op in ("draw","leave"):
            old = e["draw"]
            if op == "leave":
                check(uid!=e["host"], "Organizer must stay in this version")
                key = users.pop(uid)["key"]
                e["rules"] = [p for p in e["rules"] if key not in p]
            else:
                check(e["state"] != "DRAWN", "Already drawn",409)
                check(len(users)>=3, "At least three participants required")
            if op=="draw" or old or e["state"]=="PAUSED":
                blocked = {(keys[a],keys[b]) for a,b in e["rules"]}
                result = None
                # An orphaned purchase blocks publication until its owner releases it.
                locks = {a:m["locked"] for a,m in users.items() if m.get("locked")}
                blocked.update((a,b) for a,target in locks.items() for b in users if b!=target)
                if len(users)>=3 and all(b in users for b in locks.values()):
                    result = repair(old,uid,blocked) if old else solve(users,blocked,e.get("prior"))
                if not result and op=="draw":
                    raise Problem("No valid draw. Review restrictions or purchase locks.",422)
                if result:
                    e.pop("prior",None)
                else:
                    previous = old or e.get("prior",{})
                    e["prior"] = {a:b for a,b in previous.items() if a in users and b in users}
                e.update(draw=result or {}, state="DRAWN" if result else "PAUSED")
                # Open enrollment after a withdrawal leaves too few people.
                if len(users)<3:
                    e.update(state="OPEN",invite="")
        else:
            raise Problem("Unknown operation")
    e["revision"] = rev+1
    store.save(e,rev)
    if op=="leave":
        return {"left":True}
    data = view(e,uid,op=="reveal")
    if token:
        data["token"] = token
    return data


class Dynamo:
    def __init__(self):
        import boto3
        self.table = boto3.resource("dynamodb").Table(os.environ["TABLE"])

    def load(self, eid):
        item = self.table.get_item(Key={"id":eid},ConsistentRead=True).get("Item")
        return json.loads(item["data"]) if item else None

    def save(self, e, expected):
        args = dict(Item=dict(id=e["id"], revision=e["revision"], data=json.dumps(e,ensure_ascii=False)))
        if expected:
            args.update(ConditionExpression="#rev = :r", ExpressionAttributeNames={"#rev":"revision"},
                        ExpressionAttributeValues={":r":expected})
        else:
            args.update(ConditionExpression="attribute_not_exists(id)")
        try:
            self.table.put_item(**args)
        except self.table.meta.client.exceptions.ConditionalCheckFailedException:
            raise Problem("Exchange changed. Refresh and retry.",409)


def respond(store, uid, raw):
    try:
        check(len(raw)<=32768)
        return 200,run(store,uid,json.loads(raw))
    except (ValueError,RecursionError):
        return 400,{"error":"Invalid JSON"}
    except Problem as err:
        return err.status,{"error":str(err)}


db = None


def handler(event, context):
    global db
    claims = event.get("requestContext",{}).get("authorizer",{}).get("jwt",{}).get("claims",{})
    if claims.get("token_use")!="access" or not claims.get("sub"):
        return {"statusCode":403,"body":'{"error":"Access token required"}'}
    if db is None:
        db = Dynamo()
    code, data = respond(db, claims["sub"],event.get("body") or "{}")
    return dict(statusCode=code,headers={"Content-Type":"application/json","Cache-Control":"no-store"},
                body=json.dumps(data))
